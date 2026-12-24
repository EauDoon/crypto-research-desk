import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HORIZONS } from '../web/packet-constants.js';
import { endAt, formatDate } from '../web/packet-format.js';
import { timestamp } from '../web/packet-validate.js';
import { InputError, readTextFile, versionLine } from './runtime.mjs';

const HOURS_PER_YEAR = 365 * 24;
const DAY_MS = 86400000;
const MAX_PRICE = 1e12;
const MAX_CLOSES_BYTES = 256 * 1024;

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

const validVolatility = value => Number.isFinite(value) && value > 0 && value <= 1000;
const deviationAt = (volatility, hours) => volatility / 100 * Math.sqrt(hours / HOURS_PER_YEAR);
// P(price < level) at one horizon, in percent.
const below = (level, price, deviation) => normalCdf((Math.log(level / price) + deviation * deviation / 2) / deviation) * 100;
function split([bearUpper, bullLower], price, deviation) {
  const bear = round(below(bearUpper, price, deviation), 2), bull = round(100 - below(bullLower, price, deviation), 2);
  return [bear, round(100 - bear - bull, 2), bull];
}

// P(the price trades at a level at any time before one horizon ends), in percent, by the
// reflection principle for the same driftless price. It is the odds of a touch, not of an end price.
function touch(level, price, deviation) {
  const distance = Math.abs(Math.log(level / price)), half = deviation * deviation / 2 * (level < price ? 1 : -1);
  return round((normalCdf((half - distance) / deviation) + price / level * normalCdf((-half - distance) / deviation)) * 100, 1);
}

// Annualized volatility at a horizon from listed-option points of [hours to expiry, volatility].
// Total variance is linear in time between two expiries. Outside them the nearest point holds.
export function termVolatility(term, hours) {
  const points = [...term].sort((left, right) => left[0] - right[0]);
  const after = points.findIndex(([expiry]) => expiry >= hours);
  if (after <= 0) return points.at(after)[1];
  const [[nearHours, near], [farHours, far]] = [points[after - 1], points[after]];
  const start = near * near * nearHours, end = far * far * farHours;
  return Math.sqrt((start + (end - start) * (hours - nearHours) / (farHours - nearHours)) / hours);
}

// One horizon again with option skew: volatility is a parabola in log-strike through a put wing, the
// at-the-money point of the same expiry and a call wing. A digital option under a smile is
// P(price < K) = N(-d2) + density(d2) * sqrt(time) * slope of volatility in log-strike.
export function skewRow(row, price, atTheMoney, wings) {
  const [low, high] = [...wings].sort((left, right) => left[0] - right[0]);
  if (wings.length !== 2 || !(low[0] > 0 && low[0] < price && high[0] > price) || !wings.every(([, volatility]) => validVolatility(volatility)))
    throw new InputError('--wing needs one strike below and one above the reference, each with its volatility.');
  const [x1, x2] = [Math.log(low[0] / price), Math.log(high[0] / price)];
  const [y1, y2] = [(low[1] - atTheMoney) / x1, (high[1] - atTheMoney) / x2];
  const curve = (y2 - y1) / (x2 - x1), slope = y1 - curve * x1;
  const { hours } = HORIZONS.find(item => item.id === row.id), root = Math.sqrt(hours / HOURS_PER_YEAR);
  const scale = row.annualizedVolatilityPercent / atTheMoney / 100;
  const chance = level => {
    const x = Math.log(level / price), deviation = scale * (atTheMoney + slope * x + curve * x * x) * root, d2 = -x / deviation - deviation / 2;
    return (normalCdf(-d2) + Math.exp(-d2 * d2 / 2) / Math.sqrt(2 * Math.PI) * root * scale * (slope + 2 * curve * x)) * 100;
  };
  const bear = round(chance(row.bearUpper), 1), bull = round(100 - chance(row.bullLower), 1);
  if (!(bear > 0 && bull > 0 && bear + bull < 100)) throw new InputError('The --wing volatilities give impossible odds. Check the strikes, the expiry and the marks.');
  return { id: row.id, probabilities: [bear, round(100 - bear - bull, 1), bull], wingPercent: { below: { level: low[0], percent: round(chance(low[0]), 1) }, atOrAbove: { level: high[0], percent: round(100 - chance(high[0]), 1) } } };
}

// Baseline probabilities under one declared model: a lognormal price with no drift
// in price (its expected value is the reference) and one constant annualized volatility,
// or one volatility for each horizon from listed options (term).
// It is a starting point for the Quant lane, never evidence that the model is right.
export function horizonBaseline({ price, volatility, term = null, cutoff, width = 1, bounds = {}, sampleSize = null, versus = [] }) {
  if (!(Number.isFinite(price) && price > 0 && price <= MAX_PRICE)) throw new InputError('--price must be a positive number no greater than 1 trillion.');
  if (term ? term.length === 0 || !term.every(([hours, value]) => hours > 0 && validVolatility(value)) || new Set(term.map(([hours]) => hours)).size !== term.length
    : !validVolatility(volatility)) throw new InputError((term ? '--iv points need different hours to expiry above 0 and' : '--vol must be') + ' an annualized percentage above 0 and at most 1000.');
  if (!versus.every(validVolatility)) throw new InputError('--versus must be an annualized percentage above 0 and at most 1000.');
  if (!(Number.isFinite(width) && width > 0 && width <= 5)) throw new InputError('--width must be above 0 and at most 5.');
  if (timestamp(cutoff) === null) throw new InputError('--cutoff must be an ISO time with seconds and an offset, for example 2026-09-10T12:00:00Z.');
  if (sampleSize !== null && !(Number.isSafeInteger(sampleSize) && sampleSize > 0)) throw new InputError('--sample must be a positive whole number of observations.');
  const horizons = HORIZONS.map(horizon => {
    const annualized = term ? termVolatility(term, horizon.hours) : volatility;
    const deviation = deviationAt(annualized, horizon.hours);
    const [bearUpper, bullLower] = bounds[horizon.id]
      ?? [significant(price * Math.exp(-width * deviation)), significant(price * Math.exp(width * deviation))];
    if (!(bearUpper > 0 && bearUpper < bullLower && bullLower <= MAX_PRICE)) throw new InputError('The bounds for ' + horizon.id + ' must be two increasing positive prices.');
    return {
      id: horizon.id, endAt: endAt(cutoff, horizon.hours), ...(term ? { annualizedVolatilityPercent: round(annualized, 2) } : {}),
      oneSigmaPercent: round(deviation * 100, 2), bearUpper, bullLower,
      probabilities: split([bearUpper, bullLower], price, deviation),
      touchPercent: { bearUpper: touch(bearUpper, price, deviation), bullLower: touch(bullLower, price, deviation) },
      returnsPercent: { bearUpper: round((bearUpper / price - 1) * 100, 2), bullLower: round((bullLower / price - 1) * 100, 2) },
      ...(versus.length ? { versus: versus.map(value => ({ annualizedVolatilityPercent: value,
        probabilities: split([bearUpper, bullLower], price, deviationAt(value, horizon.hours)) })) } : {}),
    };
  });
  return {
    reference: { price, capturedAt: cutoff, ...(term ? { optionPoints: term.map(([hoursToExpiry, annualizedVolatilityPercent]) => ({ hoursToExpiry, annualizedVolatilityPercent })) }
      : { annualizedVolatilityPercent: volatility }) },
    horizons,
    method: {
      basis: sampleSize === null ? 'judgmental' : 'model-derived',
      description: 'Baseline from a lognormal price with zero expected return and ' + (term ? 'one listed-option volatility for each horizon' : 'one constant annualized volatility')
        + ', scaled by the square root of time over a 365-day year.',
      transformations: (term ? 'Total variance interpolated between option expiries, flat outside them; ' : '') + 'sigma = volatility * sqrt(hours / 8760); P(price < K) = N((ln(K / reference) + sigma^2 / 2) / sigma).',
      regimeAdjustment: 'None applied. State any adjustment and its reason.',
      eventAssumptions: 'No scheduled event is priced beyond what the volatility input already reflects.',
      limitations: 'Real crypto returns have fatter tails and changing volatility, so tail probabilities are understated. No calibration is claimed.',
      sampleSize,
    },
    remaining: 'Before this becomes a Quant record, copy reference.price into referencePrice, and add a driver, trigger and invalidation for each scenario, a confidence, sourceWindow and observationFrequency, and the freeze receipt of the price and the volatility input.',
  };
}

// Daily closes from the YYYY-MM-DD,price lines of a file. Other lines are skipped, so a whole
// regime packet can be read as it is. Days must be consecutive, because a missing day would be
// read as one large daily move, and finished by the cutoff.
export function parseCloses(text, cutoff) {
  const rows = text.split(/\r?\n/).map(line => line.trim()).filter(line => /^\d{4}-\d{2}-\d{2},/.test(line)).map(line => {
    const [date, close] = [line.slice(0, 10), line.slice(11)], day = timestamp(date + 'T00:00:00Z');
    if (day === null || !NUMBER.test(close) || !(Number(close) > 0)) throw new InputError('A --closes line must be YYYY-MM-DD,<price above 0>.');
    if (day + DAY_MS > timestamp(cutoff)) throw new InputError('--closes has a day that was not finished at the cutoff.');
    return [day, Number(close)];
  }).sort((left, right) => left[0] - right[0]);
  if (rows.length < 8) throw new InputError('--closes needs at least 8 daily closes.');
  if (rows.some((row, index) => index && row[0] - rows[index - 1][0] !== DAY_MS)) throw new InputError('--closes has a missing or repeated day.');
  return rows;
}

const realizedPercent = returns => {
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  return round(Math.sqrt(returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1) * 365) * 100, 1);
};
const logReturns = rows => rows.slice(1).map((row, index) => Math.log(row[1] / rows[index][1]));

// Trend, realized volatility, and how often past moves ended outside the same percentage bounds.
// The windows overlap, so the counts are a check on shape and not an independent sample.
export function closesCheck(rows, result) {
  const prices = rows.map(row => row[1]), price = result.reference.price;
  const day = value => new Date(value).toISOString().slice(0, 10);
  const extreme = pick => { const value = pick(...prices), row = rows.findLast(item => item[1] === value); return { price: value, day: day(row[0]) }; };
  const averages = [...new Set([50, 200].filter(days => days < prices.length).concat(prices.length))].map(days => {
    const average = prices.slice(-days).reduce((sum, value) => sum + value, 0) / days;
    return { days, price: significant(average), referencePercent: round((price / average - 1) * 100, 1) };
  });
  const returns = logReturns(rows);
  const change = days => ({ days, percent: round((prices.at(-1) / prices.at(-1 - days) - 1) * 100, 1) });
  // One crash can carry a whole window, so the largest day is named and the volatility is shown without it.
  const month = returns.slice(-30), largest = month.reduce((best, value, index) => Math.abs(value) > Math.abs(month[best]) ? index : best, 0);
  const jump = { day: day(rows[rows.length - month.length + largest][0]), percent: round((Math.exp(month[largest]) - 1) * 100, 1), days: month.length,
    annualizedPercentWithout: realizedPercent(month.filter((value, index) => index !== largest)) };
  const spans = [...new Set([7, 14, 30, 60, 90].filter(days => days < returns.length).concat(returns.length))];
  const realized = spans.map(days => ({ days, annualizedPercent: realizedPercent(returns.slice(-days)) }));
  const outside = HORIZONS.filter(horizon => horizon.hours >= 24).flatMap(({ id, hours }) => {
    const step = hours / 24, row = result.horizons.find(item => item.id === id);
    return [...new Set([30, returns.length])].filter(days => days <= returns.length && days > step).map(days => {
      const sample = prices.slice(-(days + 1)), moves = sample.slice(step).map((value, index) => value / sample[index] * price);
      return { id, days, windows: moves.length, below: moves.filter(value => value < row.bearUpper).length, atOrAbove: moves.filter(value => value >= row.bullLower).length };
    });
  });
  return { firstDay: day(rows[0][0]), lastDay: day(rows.at(-1)[0]), closes: rows.length, averages, high: extreme(Math.max), low: extreme(Math.min), changes: [7, 30].filter(days => days < prices.length).map(change), realized, jump, outside };
}

// P(price < level) at round prices across two sigma each side, so boundaries can be read off, not computed.
export function levelLadder(result) {
  const { price } = result.reference;
  return result.horizons.map(row => {
    const deviation = deviationAt(row.annualizedVolatilityPercent ?? result.reference.annualizedVolatilityPercent, HORIZONS.find(item => item.id === row.id).hours);
    const low = price * Math.exp(-2 * deviation), high = price * Math.exp(2 * deviation), rough = (high - low) / 16;
    const power = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].find(factor => factor * power >= rough) * power;
    const levels = [];
    for (let index = Math.ceil(low / step); index * step <= high; index++) levels.push(significant(index * step));
    return { id: row.id, levels: levels.map(level => ({ level, belowPercent: round(below(level, price, deviation), 1) })) };
  });
}

const NUMBER = /^\d+(?:\.\d+)?$/;
const OPTIONS = { '--price': 'price', '--vol': 'volatility', '--cutoff': 'cutoff', '--width': 'width', '--sample': 'sampleSize' };

// Returns the parsed options, or null for unusable arguments.
export function parseArguments(args) {
  const options = { bounds: {} };
  let table = false, ladder = false, closes = null;
  const wings = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--table' && !table) { table = true; continue; }
    if (arg === '--ladder' && !ladder) { ladder = true; continue; }
    const value = args[++index];
    if (value === undefined) return null;
    if (arg === '--closes' && closes === null) { closes = value; continue; }
    if (arg === '--versus') {
      if (!NUMBER.test(value)) return null;
      (options.versus ??= []).push(Number(value));
      continue;
    }
    if (arg === '--iv' || arg === '--wing') {
      const match = /^(\d+(?:\.\d+)?)=(\d+(?:\.\d+)?)$/.exec(value);
      if (!match) return null;
      if (arg === '--wing') { wings.push([Number(match[1]), Number(match[2])]); continue; }
      (options.term ??= []).push([Number(match[1]), Number(match[2])]);
      continue;
    }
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
  if (Object.hasOwn(options, 'volatility') === Object.hasOwn(options, 'term') || (wings.length && !options.term)) return null;
  return ['price', 'cutoff'].every(field => Object.hasOwn(options, field)) ? { options, table, ladder, closes, wings } : null;
}

export function markdownTable(result) {
  const signed = value => (value > 0 ? '+' : '') + value.toFixed(2) + '%';
  const odds = values => values.map(value => value.toFixed(1)).join(' / ');
  const { horizons, history, ladder, skew } = result, versus = horizons[0].versus ?? [];
  const extra = [];
  if (ladder || history) extra.push('', 'Odds of trading at a boundary at any time before the end, below / above: '
    + horizons.map(row => row.id + ' ' + row.touchPercent.bearUpper.toFixed(1) + '% / ' + row.touchPercent.bullLower.toFixed(1) + '%').join(', ') + '.');
  if (horizons[0].annualizedVolatilityPercent) extra.push('', 'Volatility used: ' + horizons.map(row => row.id + ' ' + row.annualizedVolatilityPercent + '%').join(', ') + '.');
  if (skew) extra.push('', skew.id + ' with the option skew: ' + odds(skew.probabilities) + ' Bear / Base / Bull. Below ' + skew.wingPercent.below.level + ': ' + skew.wingPercent.below.percent.toFixed(1)
    + '%. At or above ' + skew.wingPercent.atOrAbove.level + ': ' + skew.wingPercent.atOrAbove.percent.toFixed(1) + '%.');
  if (versus.length) {
    extra.push('', '| Bear / Base / Bull at | ' + versus.map(item => item.annualizedVolatilityPercent + '%').join(' | ') + ' |', '| --- |' + ' --- |'.repeat(versus.length),
      ...horizons.map(row => '| ' + [row.id, ...row.versus.map(item => odds(item.probabilities))].join(' | ') + ' |'));
  }
  if (history) {
    extra.push('', 'Trend from the closes: the reference is ' + history.averages.map(item => signed(item.referencePercent) + ' against the ' + item.days + '-day average of ' + item.price).join(' and ')
      + '. Highest close ' + history.high.price + ' on ' + history.high.day + ', lowest ' + history.low.price + ' on ' + history.low.day + '. Last close '
      + history.changes.map(item => signed(item.percent) + ' over ' + item.days + ' days').join(' and ') + '.',
    'Largest day of the last ' + history.jump.days + ': ' + signed(history.jump.percent) + ' on ' + history.jump.day + '. Realized volatility without that day: ' + history.jump.annualizedPercentWithout.toFixed(1) + '%.',
    'Realized volatility from ' + history.closes + ' closes, ' + history.firstDay + ' to ' + history.lastDay + ': '
      + history.realized.map(item => item.days + 'd ' + item.annualizedPercent.toFixed(1) + '%').join(', ') + '.',
    'Past moves that ended outside the same percentage bounds (overlapping windows, a shape check only): '
      + history.outside.map(item => item.id + ' over ' + item.days + 'd, ' + item.below + ' below and ' + item.atOrAbove + ' at or above of ' + item.windows).join('; ') + '.');
  }
  if (ladder) extra.push('', 'P(price < level), %:', ...ladder.map(row => '- ' + row.id + ': ' + row.levels.map(item => item.level + ' ' + item.belowPercent.toFixed(1)).join(', ')));
  return [
    '| Horizon | Ends (UTC) | 1 sigma | Bear below | Base | Bull at or above | Bear / Base / Bull |',
    '| --- | --- | ---: | ---: | --- | ---: | --- |',
    ...result.horizons.map(row => '| ' + [row.id, formatDate(row.endAt, 'UTC').split(' UTC')[0], row.oneSigmaPercent.toFixed(2) + '%',
      row.bearUpper + ' (' + signed(row.returnsPercent.bearUpper) + ')', row.bearUpper + ' to ' + row.bullLower,
      row.bullLower + ' (' + signed(row.returnsPercent.bullLower) + ')', row.probabilities.map(value => value.toFixed(2) + '%').join(' / ')].join(' | ') + ' |'),
    ...extra,
  ].join('\n') + '\n';
}

const usage = [
  'Usage: npm run horizon:math -- --price <reference> --cutoff <ISO time with offset>',
  '         (--vol <annualized %> | --iv <hours to expiry>=<annualized %> [--iv ...])',
  '         [--width <sigmas>] [--bounds <12h|24h|3d|7d>=<bear upper>/<bull lower>]... [--sample <n>]',
  '         [--versus <annualized %>]... [--wing <strike>=<annualized %> --wing ...] [--closes <file>]',
  '         [--ladder] [--table]',
  '       npm run horizon:math -- --help | --version',
  '',
  'Computes baseline Bear, Base and Bull probabilities for the four required horizons from one',
  'reference price and one annualized volatility, offline. The model is a lognormal price with zero',
  'expected return. Bounds default to --width standard deviations each side of the reference (1).',
  '',
  '  --iv      one listed-option volatility and its hours to expiry; repeat it, and total variance is',
  '            interpolated so that each horizon gets its own volatility',
  '  --versus  the same bounds at another volatility, for the sensitivity table',
  '  --wing    one put strike below and one call strike above the reference, at the expiry of the last',
  '            --iv point: adds the 7-day odds with the option skew',
  '  --closes  a file with consecutive finished daily closes, one YYYY-MM-DD,price a line. Other lines',
  '            are skipped. Adds averages, the highest and lowest close, the largest day, realized',
  '            volatility, how often past moves ended outside the same percentage bounds and, without',
  '            --versus, the odds at the 30-day realized volatility',
  '  --ladder  P(price < level) at round prices, to choose the bounds from',
  '',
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
    process.stderr.write('Cannot compute a baseline: give --price, --cutoff and one of --vol or --iv.\n\n' + usage);
    process.exitCode = 2;
  } else try {
    const { options } = parsed;
    let closes = null;
    if (parsed.closes !== null) {
      if (timestamp(options.cutoff) === null) horizonBaseline(options);
      closes = parseCloses(await readTextFile(parsed.closes, MAX_CLOSES_BYTES), options.cutoff);
      options.versus ??= [realizedPercent(logReturns(closes).slice(-30))];
    }
    const result = horizonBaseline(options);
    if (closes) result.history = closesCheck(closes, result);
    if (parsed.wings.length) result.skew = skewRow(result.horizons.at(-1), options.price, [...options.term].sort((left, right) => left[0] - right[0]).at(-1)[1], parsed.wings);
    if (parsed.ladder) result.ladder = levelLadder(result);
    process.stdout.write(parsed.table ? markdownTable(result) : JSON.stringify(result, null, 2) + '\n');
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    process.stderr.write('Cannot compute a baseline: ' + error.message + '\n');
    process.exitCode = 2;
  }
}
