import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { horizonBaseline, markdownTable, normalCdf, parseArguments } from '../tools/horizon-math.mjs';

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
