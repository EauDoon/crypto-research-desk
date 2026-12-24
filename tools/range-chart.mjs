import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HORIZONS } from '../web/packet-constants.js';
import { endAt, formatDate, formatPrice } from '../web/packet-format.js';
import { timestamp } from '../web/packet-validate.js';
import { InputError, versionLine } from './runtime.mjs';

const LEFT = 92, RIGHT = 640, TOP = 100, BOTTOM = 372;
const escape = text => text.replace(/[&<>"']/g, character => '&#' + character.charCodeAt(0) + ';');
const instant = value => formatDate(value, 'UTC').split(' UTC')[0];

// The `Price target range by horizon` chart of the output contract, as one standalone SVG:
// bear-to-bull connectors on a shared price axis, a dashed current price, readable in light and dark.
// A horizon without bounds stays on the axis as a visible gap.
export function rangeChart({ asset, price, source, captured, cutoff, bounds, odds = {} }) {
  if (!asset?.trim() || !source?.trim()) throw new InputError('--asset and --source must not be blank.');
  if (!(Number.isFinite(price) && price > 0)) throw new InputError('--price must be a positive number.');
  if (timestamp(captured) === null || timestamp(cutoff) === null) throw new InputError('--captured and --cutoff must be ISO times with seconds and an offset.');
  if (timestamp(captured) > timestamp(cutoff)) throw new InputError('--captured must not be after --cutoff.');
  const rows = HORIZONS.map(horizon => ({ ...horizon, bounds: bounds[horizon.id] ?? null }));
  const drawn = rows.filter(row => row.bounds);
  if (!drawn.length) throw new InputError('Give --bounds for at least one horizon.');
  const wrong = drawn.find(row => !(row.bounds[0] > 0 && row.bounds[0] < row.bounds[1]));
  if (wrong) throw new InputError('The bounds for ' + wrong.id + ' must be two increasing positive prices.');
  const unusable = Object.entries(odds).find(([id, values]) => !bounds[id] || Math.abs(values.reduce((sum, value) => sum + value, 0) - 100) > 0.011);
  if (unusable) throw new InputError('The odds for ' + unusable[0] + ' need bounds and must total 100.');
  const values = [price, ...drawn.flatMap(row => row.bounds)], minimum = Math.min(...values), maximum = Math.max(...values);
  const pad = (maximum - minimum) * 0.16, low = Math.max(0, minimum - pad), high = maximum + pad;
  const y = value => Number((BOTTOM - (value - low) / (high - low) * (BOTTOM - TOP)).toFixed(2));
  const rough = (high - low) / 5, power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find(factor => factor * power >= rough) * power;
  const text = (x, at, content, attributes = '') => '<text x="' + x + '" y="' + at + '"' + attributes + '>' + escape(content) + '</text>';
  const middle = ' text-anchor="middle"';
  const parts = [];
  for (let index = Math.ceil(low / step); index * step <= high; index++) {
    const value = Number((index * step).toPrecision(12));
    parts.push('<line class="grid" x1="' + LEFT + '" x2="' + RIGHT + '" y1="' + y(value) + '" y2="' + y(value) + '"/>',
      text(LEFT - 10, y(value) + 4, formatPrice(value), ' class="soft" text-anchor="end"'));
  }
  parts.push('<line class="now" x1="' + LEFT + '" x2="' + RIGHT + '" y1="' + y(price) + '" y2="' + y(price) + '"/>',
    text(RIGHT + 8, y(price) - 3, 'Current'), text(RIGHT + 8, y(price) + 14, formatPrice(price)));
  rows.forEach((row, index) => {
    const x = LEFT + 62 + index * 133;
    if (row.bounds) {
      const [bear, bull] = row.bounds.map(y), chance = odds[row.id];
      parts.push('<line x1="' + x + '" x2="' + x + '" y1="' + bear + '" y2="' + bull + '" stroke="#2da44e" stroke-width="5"/>',
        '<circle cx="' + x + '" cy="' + bull + '" r="7.5" fill="#e85aad"/>', '<circle cx="' + x + '" cy="' + bear + '" r="7.5" fill="#f0883e"/>',
        text(x, bull - 14, 'Bull ' + formatPrice(row.bounds[1]), ' class="halo"' + middle), text(x, bear + 24, 'Bear ' + formatPrice(row.bounds[0]), ' class="halo"' + middle));
      if (chance) {
        // The Base label stays inside its zone and clear of the dashed line of the current price.
        const zone = (bear + bull) / 2, line = y(price), at = Math.abs(zone - line) < 16 ? (line - bull > bear - line ? line - 10 : line + 20) : zone + 5;
        const strong = ' class="halo" font-weight="600"';
        parts.push(text(x, bull - 31, chance[2] + '%', strong + middle), text(x, bear + 41, chance[0] + '%', strong + middle), text(x + 12, at, 'Base ' + chance[1] + '%', strong));
      }
    } else parts.push(text(x, BOTTOM + 14, 'Incomplete', ' class="soft"' + middle));
    parts.push(text(x, 414, row.id, middle + ' font-weight="600"'), text(x, 432, instant(endAt(cutoff, row.hours)).slice(0, -3), ' class="soft" font-size="11.5"' + middle));
  });
  const quote = asset.includes('/') ? ' (' + asset.split('/').at(-1).trim() + ')' : '';
  const summary = drawn.map(row => row.id + ' bear ' + formatPrice(row.bounds[0]) + ', bull ' + formatPrice(row.bounds[1]) + (odds[row.id] ? ', odds ' + odds[row.id].join(' / ') + '%' : '')).join('; ');
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 496" role="img" aria-labelledby="title summary" font-family="system-ui, sans-serif" font-size="13.5">\n'
    + '<title id="title">Price target range by horizon</title>\n<desc id="summary">' + escape(asset + '. Current ' + formatPrice(price) + '. ' + summary + '.') + '</desc>\n'
    + '<style>text{fill:#1b1f24}.soft{fill:#57606a}.back{fill:#fff}.grid{stroke:#d8dee4}.now{stroke:#57606a;stroke-width:1.5;stroke-dasharray:6 5}.halo{paint-order:stroke;stroke:#fff;stroke-width:4px}'
    + '@media(prefers-color-scheme:dark){text{fill:#e6edf3}.soft{fill:#9da7b1}.back{fill:#0f0f0f}.grid{stroke:#30363d}.now{stroke:#9da7b1}.halo{stroke:#0f0f0f}}</style>\n'
    + '<rect class="back" width="740" height="496"/>\n'
    + text(24, 32, 'Price target range by horizon', ' font-size="19" font-weight="600"') + '\n'
    + text(24, 54, asset + '. ' + source + ' ' + formatPrice(price) + ', captured ' + instant(captured) + ' UTC', ' class="soft"') + '\n'
    + parts.join('\n') + '\n'
    + text(24, 236, 'Price' + quote, ' class="soft" transform="rotate(-90 24 236)"' + middle) + '\n'
    + text((LEFT + RIGHT) / 2, 456, 'Forecast horizon, end time in UTC', ' class="soft"' + middle) + '\n'
    + text(24, 482, 'Targets are scenario thresholds, not guaranteed closing prices. Research only.', ' class="soft" font-size="12"') + '\n</svg>\n';
}

const OPTIONS = { '--asset': 'asset', '--price': 'price', '--source': 'source', '--captured': 'captured', '--cutoff': 'cutoff' };

// Returns the parsed options, or null for unusable arguments.
export function parseArguments(args) {
  const options = { bounds: {}, odds: {} };
  for (let index = 0; index < args.length; index += 2) {
    const [arg, value] = [args[index], args[index + 1]];
    if (value === undefined) return null;
    if (arg === '--bounds') {
      const match = /^(12h|24h|3d|7d)=(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(value);
      if (!match || Object.hasOwn(options.bounds, match[1])) return null;
      options.bounds[match[1]] = [Number(match[2]), Number(match[3])];
      continue;
    }
    if (arg === '--odds') {
      const match = /^(12h|24h|3d|7d)=(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/.exec(value);
      if (!match || Object.hasOwn(options.odds, match[1])) return null;
      options.odds[match[1]] = match.slice(2).map(Number);
      continue;
    }
    const field = Object.hasOwn(OPTIONS, arg) ? OPTIONS[arg] : null;
    if (!field || Object.hasOwn(options, field) || (field === 'price' && !/^\d+(?:\.\d+)?$/.test(value))) return null;
    options[field] = field === 'price' ? Number(value) : value;
  }
  return Object.values(OPTIONS).every(field => Object.hasOwn(options, field)) ? options : null;
}

const usage = [
  'Usage: npm run --silent chart:ranges -- --asset <ETH/USD> --price <reference> --source <"Kraken mid">',
  '         --captured <ISO time> --cutoff <ISO time> --bounds <12h|24h|3d|7d>=<bear upper>/<bull lower>...',
  '         [--odds <12h|24h|3d|7d>=<bear>/<base>/<bull>]... > chart.svg',
  '       npm run chart:ranges -- --help | --version',
  '',
  'Draws the "Price target range by horizon" chart as one SVG file for light and dark pages, offline.',
  'Use the ranges and the odds that Independent Risk cleared. A horizon without --bounds is shown as Incomplete.',
  '',
  'Exit codes: 0 drawn, 2 unusable input.',
].join('\n') + '\n';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const options = parseArguments(args);
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    process.stdout.write(usage);
  } else if (args.length === 1 && args[0] === '--version') {
    process.stdout.write(versionLine(fileURLToPath(new URL('..', import.meta.url))) + '\n');
  } else if (!options) {
    process.stderr.write('Cannot draw the chart: an option is missing, repeated or unknown.\n\n' + usage);
    process.exitCode = 2;
  } else try {
    process.stdout.write(rangeChart(options));
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    process.stderr.write('Cannot draw the chart: ' + error.message + '\n');
    process.exitCode = 2;
  }
}
