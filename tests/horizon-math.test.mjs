import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { closesCheck, horizonBaseline, levelLadder, markdownTable, normalCdf, parseArguments, parseCloses, skewRow, termVolatility } from '../tools/horizon-math.mjs';

const tool = fileURLToPath(new URL('../tools/horizon-math.mjs', import.meta.url));
const run = args => spawnSync(process.execPath, [tool, ...args], { encoding: 'utf8' });
const base = { price: 100, volatility: 60, cutoff: '2026-09-10T12:00:00Z' };

// Independent oracle: Simpson integration of the normal density, not the tool's approximation.
function integratedCdf(value) {
  const lower = -10, steps = 20000, width = (value - lower) / steps;
  const density = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  let sum = density(lower) + density(value);
  for (let index = 1; index < steps; index++) sum += density(lower + index * width) * (index % 2 ? 4 : 2);
  return sum * width / 3;
}

test('the normal distribution matches numerical integration', () => {
  for (const value of [-6, -2.5, -1, -0.1, 0, 0.4, 1.96, 3.3, 6]) assert.ok(Math.abs(normalCdf(value) - integratedCdf(value)) < 2e-7, String(value));
});

test('probabilities follow the stated formula and total 100 at every horizon', () => {
  const result = horizonBaseline({ ...base, bounds: { '24h': [97, 104] } });
  assert.deepEqual(result.horizons.map(row => row.id), ['12h', '24h', '3d', '7d']);
  assert.deepEqual(result.horizons[1].probabilities, [17, 72.7, 10.3]);
  assert.deepEqual(result.horizons[1].returnsPercent, { bearUpper: -3, bullLower: 4 });
  assert.equal(result.horizons[1].oneSigmaPercent, 3.14);
  assert.equal(result.horizons[3].endAt, '2026-09-17T12:00:00.000Z');
  for (const width of [0.25, 1, 2, 5]) for (const volatility of [0.5, 45, 180, 1000]) {
    for (const row of horizonBaseline({ ...base, volatility, width }).horizons) {
      assert.equal(row.probabilities.reduce((sum, value) => sum + Math.round(value * 100), 0), 10000);
      assert.ok(row.probabilities.every(value => value >= 0) && row.bearUpper < row.bullLower);
    }
  }
});

test('the expected price under the model is the reference price', () => {
  // Rebuild the distribution from one-sided probabilities and integrate the price over it.
  const sigma = 0.6 * Math.sqrt(168 / 8760);
  let mean = 0;
  const steps = 40000, step = 16 * sigma / steps;
  for (let index = 0; index < steps; index++) {
    const z = -8 * sigma + (index + 0.5) * step;
    const probability = Math.exp(-((z + sigma * sigma / 2) ** 2) / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI)) * step;
    mean += 100 * Math.exp(z) * probability;
  }
  assert.ok(Math.abs(mean - 100) < 1e-3);
});

test('a sample size decides the recorded method basis', () => {
  assert.equal(horizonBaseline(base).method.basis, 'judgmental');
  assert.equal(horizonBaseline(base).method.sampleSize, null);
  assert.equal(horizonBaseline({ ...base, sampleSize: 30 }).method.basis, 'model-derived');
});

test('unusable numbers are refused with a named option', () => {
  for (const [change, message] of [[{ price: 0 }, /--price/], [{ price: Infinity }, /--price/], [{ volatility: 0 }, /--vol/], [{ volatility: 1001 }, /--vol/],
    [{ width: 6 }, /--width/], [{ cutoff: '2026-09-10' }, /--cutoff/], [{ sampleSize: 0 }, /--sample/], [{ bounds: { '3d': [104, 97] } }, /3d/]]) {
    assert.throws(() => horizonBaseline({ ...base, ...change }), message);
  }
  const good = ['--price', '100', '--vol', '60', '--cutoff', base.cutoff];
  assert.ok(parseArguments(good));
  for (const args of [[], good.slice(0, 4), [...good, '--price', '1'], [...good, '--bounds', '2d=1/2'], [...good, '--bounds'], [...good, '--width', '-1'],
    [...good, '--toString', '1'], [...good, '--bounds', '3d=1/2', '--bounds', '3d=1/2']]) assert.equal(parseArguments(args), null, args.join(' '));
});

test('the command prints JSON or a table and separates its exit codes', () => {
  const good = ['--price', '100', '--vol', '60', '--cutoff', base.cutoff];
  const json = run(good);
  assert.equal(json.status, 0, json.stderr);
  assert.deepEqual(JSON.parse(json.stdout), horizonBaseline(base));
  const table = run([...good, '--table']);
  assert.equal(table.stdout, markdownTable(horizonBaseline(base)));
  assert.equal(table.stdout.trim().split('\n').length, 6);
  assert.equal(run(['--help']).status, 0);
  const bad = run(['--price', '0', '--vol', '60', '--cutoff', base.cutoff]);
  assert.equal(bad.status, 2);
  assert.doesNotMatch(bad.stderr, /at |file:/);
});

test('option points give each horizon its own volatility', () => {
  const term = [[168, 60], [24, 50]];
  assert.equal(termVolatility(term, 12), 50);
  assert.equal(termVolatility(term, 24), 50);
  assert.equal(termVolatility(term, 400), 60);
  // Half way in time holds half of the variance added between the two expiries.
  assert.ok(Math.abs(termVolatility(term, 96) - Math.sqrt((50 ** 2 * 24 + 60 ** 2 * 168) / 2 / 96)) < 1e-9);
  const { horizons, reference } = horizonBaseline({ ...base, volatility: undefined, term });
  assert.deepEqual(horizons.map(row => row.annualizedVolatilityPercent), [50, 50, 57.93, 60]);
  assert.deepEqual(reference.optionPoints[1], { hoursToExpiry: 24, annualizedVolatilityPercent: 50 });
  for (const bad of [[], [[24, 50], [24, 60]], [[0, 50]], [[24, 0]]]) assert.throws(() => horizonBaseline({ ...base, term: bad }), /--iv/);
});

test('the odds of a touch match a binomial price tree with a barrier', () => {
  const deviation = 0.6 * Math.sqrt(168 / 8760), steps = 1500, up = Math.exp(deviation / Math.sqrt(steps)), chance = (1 - 1 / up) / (up - 1 / up);
  const level = { below: -20, above: 25 };
  const tree = barrier => {
    let alive = new Map([[0, 1]]), touched = 0;
    for (let step = 0; step < steps; step++) {
      const next = new Map();
      for (const [node, weight] of alive) for (const [to, share] of [[node + 1, chance], [node - 1, 1 - chance]]) {
        if (to === barrier) touched += weight * share;
        else next.set(to, (next.get(to) ?? 0) + weight * share);
      }
      alive = next;
    }
    return touched * 100;
  };
  const row = horizonBaseline({ ...base, bounds: { '7d': [100 * up ** level.below, 100 * up ** level.above] } }).horizons[3];
  assert.ok(Math.abs(row.touchPercent.bearUpper - tree(level.below)) < 0.2);
  assert.ok(Math.abs(row.touchPercent.bullLower - tree(level.above)) < 0.2);
  assert.ok(row.touchPercent.bearUpper > row.probabilities[0] && row.touchPercent.bullLower > row.probabilities[2]);
});

test('the option skew row matches the slope of option prices under the same smile', () => {
  const row = horizonBaseline({ ...base, volatility: undefined, term: [[168, 60]], bounds: { '7d': [94, 107] } }).horizons[3];
  const flat = skewRow(row, 100, 60, [[92, 60], [108, 60]]);
  assert.ok(flat.probabilities.every((value, index) => Math.abs(value - row.probabilities[index]) < 0.11));
  const wings = [[92, 68], [108, 57]], time = 168 / 8760;
  const smile = strike => {
    const x = Math.log(strike / 100), points = [[Math.log(0.92), 68], [0, 60], [Math.log(1.08), 57]];
    return points.reduce((sum, [at, value], index) => sum + value * points.reduce((product, [other], position) => position === index ? product : product * (x - other) / (at - other), 1), 0) / 100;
  };
  const put = strike => {
    const deviation = smile(strike) * Math.sqrt(time), d1 = Math.log(100 / strike) / deviation + deviation / 2;
    return strike * integratedCdf(deviation - d1) - 100 * integratedCdf(-d1);
  };
  const below = strike => (put(strike + 0.05) - put(strike - 0.05)) / 0.1 * 100;
  const skew = skewRow(row, 100, 60, [...wings].reverse());
  assert.ok(Math.abs(skew.probabilities[0] - below(94)) < 0.1, String(below(94)));
  assert.ok(Math.abs(skew.probabilities[2] - (100 - below(107))) < 0.1, String(100 - below(107)));
  assert.ok(Math.abs(skew.probabilities.reduce((sum, value) => sum + value, 0) - 100) < 1e-9);
  for (const bad of [[[92, 68]], [[101, 60], [108, 57]], [[92, 68], [99, 60]], [[92, 0], [108, 57]], [[99, 900], [101, 1]]]) assert.throws(() => skewRow(row, 100, 60, bad), /--wing/);
});

const day = index => new Date(Date.UTC(2026, 7, 1 + index)).toISOString().slice(0, 10);
const closesText = prices => prices.map((price, index) => day(index) + ',' + price).join('\n');

test('daily closes are read from a packet and refused when a day is missing, unfinished or malformed', () => {
  const text = closesText(Array(10).fill(100)), cutoff = '2026-08-11T00:00:00Z';
  assert.equal(parseCloses('# Packet\n| a | b |\n' + text + '\nEnd', cutoff).length, 10);
  assert.throws(() => parseCloses(text, '2026-08-10T23:59:59Z'), /not finished/);
  assert.throws(() => parseCloses(text.split('\n').filter((line, index) => index !== 4).join('\n'), cutoff), /missing or repeated/);
  assert.throws(() => parseCloses(text + '\n' + day(3) + ',100', cutoff), /missing or repeated/);
  assert.throws(() => parseCloses(text.replace(day(2) + ',100', day(2) + ',0'), cutoff), /YYYY-MM-DD/);
  assert.throws(() => parseCloses(closesText(Array(7).fill(100)), cutoff), /at least 8/);
});

test('the closes check names the crash that carries the volatility', () => {
  const prices = [...Array(30).fill(100), ...Array(10).fill(80)];
  const cutoff = '2026-09-10T00:00:00Z', result = horizonBaseline({ ...base, price: 80, cutoff, bounds: { '24h': [76, 84] } });
  const history = closesCheck(parseCloses(closesText(prices), cutoff), result);
  assert.deepEqual(history.jump, { day: day(30), percent: -20, days: 30, annualizedPercentWithout: 0 });
  assert.deepEqual(history.changes, [{ days: 7, percent: 0 }, { days: 30, percent: -20 }]);
  assert.deepEqual([history.high.price, history.low.price], [100, 80]);
  assert.deepEqual(history.averages, [{ days: 40, price: 95, referencePercent: -15.8 }]);
  const daily = history.outside.find(row => row.id === '24h' && row.days === 30);
  assert.deepEqual([daily.windows, daily.below, daily.atOrAbove], [30, 1, 0]);
  // Realized volatility is the sample deviation of the log returns over 365 days.
  const returns = [...Array(29).fill(0), Math.log(0.8)], mean = returns.reduce((sum, value) => sum + value, 0) / 30;
  const expected = Math.sqrt(returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / 29 * 365) * 100;
  assert.ok(Math.abs(history.realized.find(row => row.days === 30).annualizedPercent - expected) < 0.051);
});

test('the ladder rises through round prices on both sides of the reference', () => {
  for (const { levels } of levelLadder(horizonBaseline(base))) {
    assert.ok(levels.length >= 8 && levels[0].level < 100 && levels.at(-1).level > 100);
    assert.ok(levels.every((item, index) => !index || (item.level > levels[index - 1].level && item.belowPercent >= levels[index - 1].belowPercent)));
  }
});

test('the command joins option points, wings and closes in one table', context => {
  const folder = mkdtempSync(join(tmpdir(), 'horizon-math-'));
  context.after(() => rmSync(folder, { recursive: true }));
  const file = join(folder, 'regime.md');
  writeFileSync(file, '# Regime\n\n' + closesText(Array.from({ length: 40 }, (value, index) => index === 30 ? 90 : 100 + index % 3)) + '\n');
  const good = ['--price', '100', '--cutoff', '2026-09-10T00:00:00Z', '--iv', '24=50', '--iv', '168=60'];
  const table = run([...good, '--wing', '92=68', '--wing', '108=57', '--closes', file, '--ladder', '--table']);
  assert.equal(table.status, 0, table.stderr);
  for (const text of ['Volatility used: 12h 50%, 24h 50%, 3d 57.93%, 7d 60%.', '7d with the option skew:', 'Largest day of the last 30:', 'Odds of trading at a boundary', '| Bear / Base / Bull at |', 'Realized volatility from 40 closes']) assert.ok(table.stdout.includes(text), text);
  const json = JSON.parse(run([...good, '--versus', '80']).stdout);
  assert.deepEqual(json.horizons[3].versus[0].probabilities, horizonBaseline({ ...base, volatility: 80, bounds: { '7d': [json.horizons[3].bearUpper, json.horizons[3].bullLower] } }).horizons[3].probabilities);
  for (const args of [[...good, '--vol', '60'], ['--price', '100', '--cutoff', base.cutoff], ['--price', '100', '--vol', '60', '--cutoff', base.cutoff, '--wing', '92=68'], [...good, '--iv', '24'], [...good, '--versus', 'x']]) assert.equal(parseArguments(args), null, args.join(' '));
  assert.equal(run([...good, '--wing', '92=68']).status, 2);
  const missing = run([...good, '--closes', join(folder, 'none.csv')]);
  assert.equal(missing.status, 2);
  assert.doesNotMatch(missing.stderr, /file:/);
});
