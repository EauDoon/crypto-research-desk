import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseArguments, rangeChart } from '../tools/range-chart.mjs';

const tool = fileURLToPath(new URL('../tools/range-chart.mjs', import.meta.url));
const run = args => spawnSync(process.execPath, [tool, ...args], { encoding: 'utf8' });
const cutoff = '2026-09-10T12:00:00Z';
const chart = { asset: 'DEMO/USD', price: 100, source: 'Demo mid', captured: cutoff, cutoff,
  bounds: { '12h': [98, 102], '24h': [97, 104], '3d': [94, 107], '7d': [90, 112] }, odds: { '7d': [17, 66, 17] } };

test('the chart carries every element the output contract asks for', () => {
  const svg = rangeChart(chart);
  for (const text of ['Price target range by horizon', 'Forecast horizon', 'Price (USD)', 'Demo mid 100, captured 10 Sep 2026', 'not guaranteed closing prices',
    '>Current<', '>Bull 112<', '>Bear 90<', '>12h<', '>24h<', '>3d<', '>7d<', '17 Sep 2026 12:00', 'prefers-color-scheme:dark']) assert.ok(svg.includes(text), text);
  assert.equal(svg.match(/fill="#e85aad"/g).length, 4);
  assert.equal(svg.match(/fill="#f0883e"/g).length, 4);
  assert.equal(svg.match(/stroke="#2da44e"/g).length, 4);
  assert.equal(svg.match(/>Base /g).length, 1);
  assert.match(svg, /<desc id="summary">[^<]*7d bear 90, bull 112, odds 17 \/ 66 \/ 17%\.<\/desc>/);
});

test('a higher price is drawn higher, and a missing horizon stays visible as a gap', () => {
  const svg = rangeChart({ ...chart, bounds: { '24h': [97, 104] }, odds: {} });
  const y = color => Number(new RegExp('cy="([\\d.]+)" r="7.5" fill="' + color).exec(svg)[1]);
  const current = Number(/class="now"[^>]* y1="([\d.]+)"/.exec(svg)[1]);
  assert.ok(y('#e85aad') < current && current < y('#f0883e'));
  assert.equal(svg.match(/>Incomplete</g).length, 3);
});

test('text from the command line cannot add markup', () => {
  const svg = rangeChart({ ...chart, asset: '<script>"&\'/USD', source: '</text><g>' });
  assert.doesNotMatch(svg, /<script|<\/text><g>/);
  assert.ok(svg.includes('&#60;script&#62;&#34;&#38;&#39;/USD'));
});

test('unusable inputs are refused by name', () => {
  for (const [change, message] of [[{ asset: ' ' }, /--asset/], [{ price: 0 }, /--price/], [{ cutoff: '2026-09-10' }, /--cutoff/], [{ captured: '2026-09-10T12:00:01Z' }, /--captured/],
    [{ bounds: {}, odds: {} }, /--bounds/], [{ bounds: { '7d': [112, 90] } }, /7d/], [{ odds: { '7d': [17, 66, 16] } }, /total 100/], [{ bounds: { '24h': [97, 104] } }, /need bounds/]]) {
    assert.throws(() => rangeChart({ ...chart, ...change }), message);
  }
});

test('the command draws the file and separates its exit codes', () => {
  const good = ['--asset', chart.asset, '--price', '100', '--source', chart.source, '--captured', cutoff, '--cutoff', cutoff, '--bounds', '24h=97/104', '--odds', '24h=17/72.7/10.3'];
  const drawn = run(good);
  assert.equal(drawn.status, 0, drawn.stderr);
  assert.equal(drawn.stdout, rangeChart({ ...chart, bounds: { '24h': [97, 104] }, odds: { '24h': [17, 72.7, 10.3] } }));
  for (const args of [[], good.slice(0, 4), [...good, '--price', '1'], [...good, '--bounds'], [...good, '--bounds', '24h=1/2'], [...good, '--bounds', '2d=1/2'],
    [...good, '--odds', '24h=1/2/97'], [...good, '--odds', '3d=1/2'], [...good, '--toString', '1'], good.with(3, '-1')]) assert.equal(parseArguments(args), null, args.join(' '));
  assert.equal(run(['--help']).status, 0);
  assert.equal(run([]).status, 2);
  const bad = run(good.with(3, '0'));
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /--price/);
  assert.doesNotMatch(bad.stderr, /at |file:/);
});
