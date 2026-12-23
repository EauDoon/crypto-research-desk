import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HORIZONS } from '../web/packet-constants.js';
import { endAt, formatDate } from '../web/packet-format.js';
import { timestamp } from '../web/packet-validate.js';
import { InputError, versionLine } from './runtime.mjs';

const HOURS_PER_YEAR = 365 * 24;
const MAX_PRICE = 1e12;

// Standard normal cumulative distribution, Abramowitz and Stegun 7.1.26.
// Its absolute error is below 1.5e-7, far inside the two decimals reported.
export function normalCdf(value) {
  const x = Math.abs(value) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return value < 0 ? (1 - erf) / 2 : (1 + erf) / 2;
}

const round = (value, digits) => Number(value.toFixed(digits));
const significant = value => Number(value.toPrecision(6));

// Baseline probabilities under one declared model: a lognormal price with no drift
// in price (its expected value is the reference) and one constant annualized volatility.
// It is a starting point for the Quant lane, never evidence that the model is right.
export function horizonBaseline({ price, volatility, cutoff, width = 1, bounds = {}, sampleSize = null }) {
  if (!(Number.isFinite(price) && price > 0 && price <= MAX_PRICE)) throw new InputError('--price must be a positive number no greater than 1 trillion.');
  if (!(Number.isFinite(volatility) && volatility > 0 && volatility <= 1000)) throw new InputError('--vol must be an annualized percentage above 0 and at most 1000.');
  if (!(Number.isFinite(width) && width > 0 && width <= 5)) throw new InputError('--width must be above 0 and at most 5.');
  if (timestamp(cutoff) === null) throw new InputError('--cutoff must be an ISO time with seconds and an offset, for example 2026-09-10T12:00:00Z.');
  if (sampleSize !== null && !(Number.isSafeInteger(sampleSize) && sampleSize > 0)) throw new InputError('--sample must be a positive whole number of observations.');
  const horizons = HORIZONS.map(horizon => {
    const deviation = volatility / 100 * Math.sqrt(horizon.hours / HOURS_PER_YEAR);
    const [bearUpper, bullLower] = bounds[horizon.id]
      ?? [significant(price * Math.exp(-width * deviation)), significant(price * Math.exp(width * deviation))];
    if (!(bearUpper > 0 && bearUpper < bullLower && bullLower <= MAX_PRICE)) throw new InputError('The bounds for ' + horizon.id + ' must be two increasing positive prices.');
    const below = level => normalCdf((Math.log(level / price) + deviation * deviation / 2) / deviation);
    const bear = round(below(bearUpper) * 100, 2), bull = round((1 - below(bullLower)) * 100, 2);
    return {
      id: horizon.id, endAt: endAt(cutoff, horizon.hours), oneSigmaPercent: round(deviation * 100, 2), bearUpper, bullLower,
      probabilities: [bear, round(100 - bear - bull, 2), bull],
      returnsPercent: { bearUpper: round((bearUpper / price - 1) * 100, 2), bullLower: round((bullLower / price - 1) * 100, 2) },
    };
  });
  return {
    reference: { price, capturedAt: cutoff, annualizedVolatilityPercent: volatility },
    horizons,
    method: {
      basis: sampleSize === null ? 'judgmental' : 'model-derived',
      description: 'Baseline from a lognormal price with zero expected return and one constant annualized volatility, scaled by the square root of time over a 365-day year.',
      transformations: 'sigma = volatility * sqrt(hours / 8760); P(price < K) = N((ln(K / reference) + sigma^2 / 2) / sigma).',
      regimeAdjustment: 'None applied. State any adjustment and its reason.',
      eventAssumptions: 'No scheduled event is priced beyond what the volatility input already reflects.',
      limitations: 'Real crypto returns have fatter tails and changing volatility, so tail probabilities are understated. No calibration is claimed.',
      sampleSize,
    },
    remaining: 'Before this becomes a Quant record, copy reference.price into referencePrice, and add a driver, trigger and invalidation for each scenario, a confidence, sourceWindow and observationFrequency, and the freeze receipt of the price and the volatility input.',
  };
}

const NUMBER = /^\d+(?:\.\d+)?$/;
const OPTIONS = { '--price': 'price', '--vol': 'volatility', '--cutoff': 'cutoff', '--width': 'width', '--sample': 'sampleSize' };

// Returns the parsed options, or null for unusable arguments.
export function parseArguments(args) {
  const options = { bounds: {} };
  let table = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--table' && !table) { table = true; continue; }
    const value = args[++index];
    if (value === undefined) return null;
    if (arg === '--bounds') {
      const match = /^(12h|24h|3d|7d)=(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(value);
      if (!match || Object.hasOwn(options.bounds, match[1])) return null;
      options.bounds[match[1]] = [Number(match[2]), Number(match[3])];
      continue;
    }
    const field = Object.hasOwn(OPTIONS, arg) ? OPTIONS[arg] : null;
    if (!field || Object.hasOwn(options, field) || (field !== 'cutoff' && !NUMBER.test(value))) return null;
    options[field] = field === 'cutoff' ? value : Number(value);
  }
  return ['price', 'volatility', 'cutoff'].every(field => Object.hasOwn(options, field)) ? { options, table } : null;
}

export function markdownTable(result) {
  const signed = value => (value > 0 ? '+' : '') + value.toFixed(2) + '%';
  return [
    '| Horizon | Ends (UTC) | 1 sigma | Bear below | Base | Bull at or above | Bear / Base / Bull |',
    '| --- | --- | ---: | ---: | --- | ---: | --- |',
    ...result.horizons.map(row => '| ' + [row.id, formatDate(row.endAt, 'UTC').split(' UTC')[0], row.oneSigmaPercent.toFixed(2) + '%',
      row.bearUpper + ' (' + signed(row.returnsPercent.bearUpper) + ')', row.bearUpper + ' to ' + row.bullLower,
      row.bullLower + ' (' + signed(row.returnsPercent.bullLower) + ')', row.probabilities.map(value => value.toFixed(2) + '%').join(' / ')].join(' | ') + ' |'),
  ].join('\n') + '\n';
}

const usage = [
  'Usage: npm run horizon:math -- --price <reference> --vol <annualized %> --cutoff <ISO time with offset>',
  '         [--width <sigmas>] [--bounds <12h|24h|3d|7d>=<bear upper>/<bull lower>]... [--sample <n>] [--table]',
  '       npm run horizon:math -- --help | --version',
  '',
  'Computes baseline Bear, Base and Bull probabilities for the four required horizons from one',
  'reference price and one annualized volatility, offline. The model is a lognormal price with zero',
  'expected return. Bounds default to --width standard deviations each side of the reference (1).',
  'With --sample the method is recorded as model-derived over that many observations; without it the',
  'method is judgmental. --table prints Markdown instead of JSON.',
  '',
  'The result is arithmetic under a stated model. It is no forecast until the Quant lane adds drivers,',
  'triggers, invalidations and frozen inputs, and Independent Risk reviews it.',
  '',
  'Exit codes: 0 computed, 2 unusable input.',
].join('\n') + '\n';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const parsed = parseArguments(args);
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    process.stdout.write(usage);
  } else if (args.length === 1 && args[0] === '--version') {
    process.stdout.write(versionLine(fileURLToPath(new URL('..', import.meta.url))) + '\n');
  } else if (!parsed) {
    process.stderr.write('Cannot compute a baseline: give --price, --vol and --cutoff, each once.\n\n' + usage);
    process.exitCode = 2;
  } else try {
    const result = horizonBaseline(parsed.options);
    process.stdout.write(parsed.table ? markdownTable(result) : JSON.stringify(result, null, 2) + '\n');
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    process.stderr.write('Cannot compute a baseline: ' + error.message + '\n');
    process.exitCode = 2;
  }
}
