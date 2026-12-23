import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { assemblePacket, parseArguments } from '../tools/assemble-packet.mjs';
import { checkSpecialist } from '../tools/check-specialist.mjs';

const directory = new URL('../examples/desk-run/', import.meta.url);
const read = async name => JSON.parse(await readFile(new URL(name + '.json', directory), 'utf8'));
const header = await read('header');
const records = { market_regime: await read('regime'), fundamental_onchain: await read('diligence'), quant_portfolio: await read('quant'), risk_officer: await read('risk') };
const now = Date.parse('2026-12-23T00:00:00Z');
const build = change => {
  const input = structuredClone({ header, records });
  change?.(input);
  return assemblePacket(input.header, input.records, now);
};

test('the example run passes every lane and opens the chart gate', async () => {
  for (const [lane, entry] of [...Object.entries(records), ['run_ledger', await read('run-ledger')]]) assert.deepEqual(checkSpecialist(lane, entry).errors, [], lane);
  const { packet, report } = build();
  assert.equal(report.valid && report.complete && report.chartEligible, true, JSON.stringify(report.gaps));
  assert.equal(packet.reference.capturedAt, records.quant_portfolio.cutoff);
  assert.deepEqual(packet.horizons.map(row => row.endAt), ['2026-09-11T00:00:00.000Z', '2026-09-11T12:00:00.000Z', '2026-09-13T12:00:00.000Z', '2026-09-17T12:00:00.000Z']);
  assert.deepEqual(packet.horizons[1].scenarios.map(row => [row.lower, row.upper, row.probability]), [[0, 97, 19], [97, 104, 69], [104, null, 12]]);
  assert.equal(packet.sources.length, 4, 'the ticker both lanes opened is one source');
  assert.equal(packet.riskReview.status, 'deliver_with_warning');
});

test('one page cited with two spellings of its URL is one source', () => {
  const { packet, report } = build(input => {
    input.records.fundamental_onchain.sources[0].url = 'https://api.example.com/funding?pair=DEMO-USD&interval=1d';
    input.records.quant_portfolio.sources[0].url = 'https://api.example.com/funding?interval=1d&pair=DEMO%2DUSD#top';
  });
  assert.deepEqual(report.errors, []);
  assert.equal(packet.sources.filter(source => source.url.includes('/funding')).length, 1);
});

test('a publication date survives a merge, and two different dates both stay visible', () => {
  const shared = records.quant_portfolio.sources.find(source => records.market_regime.sources.some(other => other.url === source.url));
  const merged = change => build(input => change(input.records.market_regime.sources.find(source => source.url === shared.url)));
  const filled = merged(source => { delete source.publishedAt; });
  assert.equal(filled.packet.sources.find(source => source.url === shared.url).publishedAt, shared.publishedAt);
  assert.equal(filled.report.chartEligible, true, JSON.stringify(filled.report.gaps));
  const differ = merged(source => { source.publishedAt = '2026-09-10T11:00:00Z'; });
  const { claim } = differ.packet.sources.find(source => source.url === shared.url);
  for (const date of ['2026-09-10T11:00:00Z', shared.publishedAt]) assert.ok(claim.includes('[Published ' + date + ']'), claim);
});

test('the reference price is the one Quant computed from', () => {
  assert.equal(build().packet.reference.price, records.quant_portfolio.referencePrice);
  assert.throws(() => build(input => { input.header.reference.price = 250; }), /unsupported field/);
  const { packet, report } = build(input => { delete input.records.quant_portfolio.referencePrice; });
  assert.equal(packet.reference.price, null);
  assert.equal(report.chartEligible, false);
});

test('the header can neither erase nor replace the venue Quant priced', () => {
  const { venue } = records.quant_portfolio;
  for (const value of ['', '  ', undefined, venue]) assert.equal(build(input => { input.header.asset.venue = value; }).packet.asset.venue, venue);
  assert.throws(() => build(input => { input.header.asset.venue = 'Other venue'; }), /header venue differs/);
  assert.equal(build(input => { delete input.records.quant_portfolio.venue; input.header.asset.venue = 'Header venue'; }).packet.asset.venue, 'Header venue');
});

test('nothing is invented for a lane that did not run', () => {
  const { packet, report } = build(input => { input.records = { quant_portfolio: input.records.quant_portfolio }; });
  assert.equal(report.valid, true);
  assert.equal(packet.thesis, '');
  assert.equal(packet.riskReview.status, 'pending');
  assert.equal(packet.riskReview.reviewer, '', 'a header review is ignored without a Risk record');
  for (const path of ['thesis', 'risks', 'riskReview']) assert.ok(report.gaps.some(gap => gap.path === path), path);
  const bare = build(input => { delete input.records.quant_portfolio.horizons; });
  assert.deepEqual(bare.packet.horizons.map(row => row.status), Array(4).fill('incomplete'));
  assert.equal(bare.report.chartEligible, false);
});

test('a blocking verdict and an unstated source review keep the chart closed', () => {
  const blocked = build(input => { input.records.risk_officer.delivery = 'withhold'; });
  assert.equal(blocked.report.valid, true);
  assert.equal(blocked.report.chartEligible, false);
  const unstated = build(input => { delete input.header.review.reviewedEverySource; });
  assert.deepEqual(unstated.packet.riskReview.sourceIds, []);
  assert.equal(unstated.report.chartEligible, false);
  const self = build(input => { input.header.review.reviewer = input.header.preparedBy.toUpperCase(); });
  assert.ok(self.report.errors.some(error => error.path === 'riskReview.reviewer'));
});

test('records that fail their lane or use another cutoff are refused by name', () => {
  const broken = build(input => { input.records.quant_portfolio.horizons[2].probabilities = [30, 45, 24]; });
  assert.deepEqual(broken, { packet: null, failures: [{ lane: 'quant_portfolio', errors: [{ path: '/horizons/2', rule: 'probabilities-total-100-with-two-decimals' }] }] });
  const mixed = build(input => { input.records.fundamental_onchain.cutoff = '2026-09-10T12:00:01Z'; });
  assert.deepEqual(mixed.failures, [{ lane: 'fundamental_onchain', errors: [{ path: '/cutoff', rule: 'one-shared-cutoff' }] }]);
  const stale = build(input => { input.records.risk_officer.cutoff = '2026-09-03T12:00:00Z'; });
  assert.deepEqual(stale.failures, [{ lane: 'risk_officer', errors: [{ path: '/cutoff', rule: 'one-shared-cutoff' }] }]);
  const unmatched = build(input => { delete input.records.risk_officer.cutoff; });
  assert.deepEqual(unmatched.failures, [{ lane: 'risk_officer', errors: [{ path: '/cutoff', rule: 'cutoff-required-to-match-the-run' }] }]);
  const sameInstant = build(input => { input.records.fundamental_onchain.cutoff = '2026-09-10T20:00:00+08:00'; });
  assert.deepEqual(sameInstant.failures, []);
});

test('one page opened twice stays one source and keeps both readings', () => {
  const { packet, report } = build(input => {
    const copy = { ...input.records.market_regime.sources[0], url: 'https://API.example.com/v1/ticker?pair=DEMO-USD#top', capturedAt: '2026-09-10T11:59:00Z',
      type: 'secondary', claim: 'DEMO/USD mid price is 100.02.', excerpt: 'bid 100.01, ask 100.03' };
    input.records.fundamental_onchain.sources.push(copy);
  });
  assert.equal(report.valid, true, JSON.stringify(report.errors));
  const merged = packet.sources.find(source => source.claim.includes('100.02'));
  assert.equal(merged.claim, '[Captured 2026-09-10T11:58:12Z] DEMO/USD mid price is 100.00.\n[Captured 2026-09-10T11:59:00Z] DEMO/USD mid price is 100.02.');
  assert.equal(merged.type, 'secondary', 'a disagreement about the source class takes the weaker class');
  assert.equal(packet.sources.length, 4);
});

test('a blank excerpt stays a gap when two captures merge', () => {
  const { packet, report } = build(input => {
    const shared = Object.values(input.records).flatMap(entry => entry.sources ?? []).filter(source => source.url.includes('/ticker'));
    shared.forEach((source, index) => { source.excerpt = ''; source.capturedAt = '2026-09-10T11:5' + (8 + index) + ':30Z'; });
  });
  const index = packet.sources.findIndex(source => source.url.includes('/ticker'));
  assert.equal(packet.sources[index].excerpt, '');
  assert.ok(report.gaps.some(gap => gap.path === 'sources[' + index + '].excerpt'));
  assert.equal(report.chartEligible, false);
});

test('the header accepts only its own fields', () => {
  assert.throws(() => build(input => { input.header.allocation = 2; }), /unsupported field/);
  assert.throws(() => build(input => { input.header.reference.capturedAt = '2026-09-10T12:00:00Z'; }), /unsupported field/);
  assert.throws(() => build(input => { delete input.header.asset; }), /must be an object/);
  assert.throws(() => build(input => { delete input.records.quant_portfolio; }), /Quant record is required/);
  assert.throws(() => build(input => { input.records.quant_portfolio.unknowns = Array.from({ length: 40 }, (_, index) => 'Unknown ' + index); }), /more than 32 unknowns/);
});

test('arguments name each record once', () => {
  assert.deepEqual(parseArguments(['--header', 'h', '--quant', 'q', '--risk', 'r']), { header: 'h', files: { quant_portfolio: 'q', risk_officer: 'r' } });
  for (const args of [[], ['--header', 'h'], ['--quant', 'q'], ['--header', 'h', '--quant'], ['--header', 'h', '--quant', 'q', '--quant', 'q'],
    ['--header', 'h', '--quant', 'q', '--scout', 's'], ['--header', '--quant', 'q', 'x']]) assert.equal(parseArguments(args), null, args.join(' '));
});

test('the command writes the packet and keeps messages off standard output', async () => {
  const tool = fileURLToPath(new URL('../tools/assemble-packet.mjs', import.meta.url));
  const run = args => spawnSync(process.execPath, [tool, ...args], { encoding: 'utf8' });
  const file = name => fileURLToPath(new URL(name + '.json', directory));
  const good = run(['--header', file('header'), '--quant', file('quant'), '--regime', file('regime'), '--diligence', file('diligence'), '--risk', file('risk')]);
  assert.equal(good.status, 0, good.stderr);
  assert.deepEqual(JSON.parse(good.stdout), build().packet);
  assert.match(good.stderr, /no open gaps/);
  const scratch = await mkdtemp(join(tmpdir(), 'assemble-'));
  try {
    const broken = join(scratch, 'broken-quant.json');
    await writeFile(broken, JSON.stringify({ ...records.quant_portfolio, unknowns: 'none' }));
    const failed = run(['--header', file('header'), '--quant', broken]);
    assert.deepEqual([failed.status, failed.stdout], [1, '']);
    assert.match(failed.stderr, /"lane": "quant_portfolio"/);
    const missing = run(['--header', file('header'), '--quant', join(scratch, 'absent.json')]);
    assert.deepEqual([missing.status, missing.stdout], [2, '']);
    assert.ok(!missing.stderr.includes(scratch), 'local paths are never echoed');
  } finally { await rm(scratch, { recursive: true, force: true }); }
});
