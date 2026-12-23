import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PACKET_BYTES, MAX_JSON_INPUT_BYTES, HORIZONS, parsePacket, validatePacket, blankPacket, timestamp,
  endAt, safeSourceUrl, formatPrice, formatDate, intervalLabel, returnLabel,
  chartThresholds, exportMarkdown,
} from '../web/packet.js';
import { examplePacket } from '../web/example.js';

const NOW = Date.parse('2026-08-20T10:00:00Z');
function research() {
  const packet = examplePacket();
  packet.kind = 'research';
  packet.sources[0].url = 'https://www.iana.org/domains/reserved';
  packet.sources[1].url = 'https://www.rfc-editor.org/rfc/rfc2606';
  return packet;
}
const validate = packet => validatePacket(packet, NOW);

for (const [description, field, value] of [
  ['impossible calendar date', 'publishedAt', '2026-02-30T07:00:00Z'],
  ['publication after capture', 'publishedAt', '2026-08-20T08:30:00.001Z'],
  ['capture after cutoff', 'capturedAt', '2026-08-20T09:00:00.001Z'],
]) {
  test('dated source count excludes ' + description, () => {
    const packet = examplePacket();
    packet.sources[0][field] = value;
    const report = validate(packet);
    assert.equal(report.valid, false);
    assert.equal(report.chartEligible, false);
    assert.equal(report.datedSourceCount, 1);
  });
}

test('dated source count follows the same five-minute clock allowance as the chart', () => {
  const packet = examplePacket();
  packet.sources[1].capturedAt = packet.reference.capturedAt;
  packet.riskReview.reviewedAt = packet.reference.capturedAt;
  const boundary = Date.parse(packet.reference.capturedAt) - 5 * 60_000;
  const within = validatePacket(packet, boundary);
  const outside = validatePacket(packet, boundary - 1);
  assert.equal(within.chartEligible, true);
  assert.equal(outside.chartEligible, false);
  assert.equal(within.datedSourceCount, 2);
  assert.equal(outside.datedSourceCount, 1);
});

function rejectMutations(mutations, complete = false) {
  for (const mutate of mutations) {
    const packet = research(); mutate(packet);
    assert.equal(validate(packet)[complete ? 'chartEligible' : 'valid'], false, mutate.toString());
  }
}

test('the fictional example is complete; a blank packet stays incomplete', () => {
  assert.equal(validate(examplePacket()).chartEligible, true);
  assert.ok(validate(examplePacket()).warnings.some(item => item.message.includes('fictional')));
  const blank = validate(blankPacket());
  assert.equal(blank.valid, true);
  assert.equal(blank.complete, false);
  assert.ok(blank.gaps.some(item => item.path === 'reference.price'));
  assert.deepEqual(chartThresholds(blankPacket(), NOW), []);
});

test('JSON round trips preserve values and reject duplicate or reserved keys', () => {
  const parsed = parsePacket(JSON.stringify(examplePacket()));
  assert.equal(Object.getPrototypeOf(parsed), null);
  assert.equal(validate(parsed).complete, true);
  assert.equal(JSON.stringify(parsed), JSON.stringify(examplePacket()));
  for (const text of ['{"a":1,"a":2}', '{"a":1,"\\u0061":2}',
    '{"__proto__":{"polluted":true}}', '{"nested":{"constructor":{}}}', '{"prototype":{}}']) {
    assert.throws(() => parsePacket(text), /Duplicate|Reserved/);
  }
  assert.equal({}.polluted, undefined);
});

test('malformed, overlarge, deep, and lossy numeric inputs are rejected', () => {
  for (const text of ['[]', 'null', 'true', '{} false', '{"x":01}', '{"x":1,}', '{"x":[1,]}',
    '{"x":"\\u0000}', '{"x":NaN}', '{"x":Infinity}', '{"x":1e999}',
    '{"x":9007199254740993}', '{"x":1e-999}', '{"x":0.1234567890123456789}',
    '{"x":"\\uD800"}', '{"x":"\\uDC00"}', '{"x":"' + '\ud800' + '"}']) {
    assert.throws(() => parsePacket(text), undefined, text);
  }
  assert.throws(() => parsePacket('{"x":"' + 'a'.repeat(MAX_JSON_INPUT_BYTES) + '"}'), /320 KiB/);
  assert.throws(() => parsePacket('{"x":' + '['.repeat(18) + '0' + ']'.repeat(18) + '}'), /complex/);
  assert.throws(() => parsePacket('{"x":[' + Array(129).fill('0').join(',') + ']}'), /128/);
  assert.equal(parsePacket('{"x":4e-9,"y":100.000,"z":1.20e2}').x, 4e-9);
  assert.equal(parsePacket('{"x":4e-9,"y":100.000,"z":1.20e2}').z, 120);
});

test('negative zero is rejected before JSON export can erase its sign', () => {
  for (const text of ['{"x":-0}', '{"x":-0.0e5}']) assert.throws(() => parsePacket(text), /Negative zero/);
  for (const mutate of [
    packet => { packet.horizons[0].scenarios[0].lower = -0; },
    packet => { packet.horizons[0].scenarios[0].probability = -0; packet.horizons[0].scenarios[1].probability += 25; },
  ]) {
    const packet = research(); mutate(packet);
    assert.equal(validate(packet).valid, false);
    assert.deepEqual(chartThresholds(packet, NOW), []);
  }
});

test('formatted exports remain importable at the semantic packet-size boundary', () => {
  const packet = examplePacket();
  packet.sources = Array.from({ length: 32 }, (_, index) => ({
    id: 'source-' + index, title: 'Source ' + index, url: 'https://example.com/source-' + index,
    type: 'primary', publishedAt: '2026-08-20T07:00:00Z', capturedAt: '2026-08-20T08:00:00Z',
    claim: 'c'.repeat(3890), excerpt: 'e'.repeat(3890),
  }));
  packet.riskReview.sourceIds = packet.sources.map(source => source.id);
  const compact = JSON.stringify(packet);
  const formatted = JSON.stringify(packet, null, 2) + '\n';
  const bytes = value => new TextEncoder().encode(value).length;
  assert.ok(bytes(compact) <= MAX_PACKET_BYTES);
  assert.ok(bytes(formatted) > MAX_PACKET_BYTES && bytes(formatted) <= MAX_JSON_INPUT_BYTES);
  const parsed = parsePacket(formatted);
  assert.equal(JSON.stringify(parsed), compact);
  assert.equal(validate(parsed).valid, true);
});

test('missing and mistyped fields fail without throwing or enabling a chart', () => {
  const sample = examplePacket();
  for (const key of Object.keys(sample)) {
    const missing = structuredClone(sample); delete missing[key];
    assert.equal(validate(missing).valid, false, 'missing ' + key);
    for (const value of [null, true, 42]) {
      assert.equal(validate({ ...sample, [key]: value }).chartEligible, false, key + ': ' + value);
    }
  }
  for (const node of ['asset', 'reference', 'method', 'riskReview']) {
    const packet = examplePacket(); packet[node].unsupported = true;
    assert.equal(validate(packet).valid, false, node);
  }
  for (const value of [null, [], 3, 'text', undefined]) assert.equal(validate(value).valid, false);
});

test('validation accepts only portable JSON topology without invoking accessors', () => {
  const hidden = research();
  Object.defineProperty(hidden.asset, 'symbol', { value: 'DEMO', enumerable: false });
  assert.equal(validate(hidden).valid, false);

  const symbolic = research();
  symbolic.asset[Symbol('hidden')] = 'not portable';
  assert.equal(validate(symbolic).valid, false);

  let reads = 0;
  const accessor = research();
  Object.defineProperty(accessor.asset, 'symbol', {
    enumerable: true,
    get() { reads++; return reads === 1 ? 'DEMO' : 'CHANGED'; },
  });
  const report = validate(accessor);
  assert.equal(report.valid, false);
  assert.equal(report.errors[0].path, 'packet');
  assert.equal(reads, 0);
  assert.throws(() => exportMarkdown(accessor, NOW), /structural errors/);
  assert.equal(reads, 0);
});

test('calendar dates and explicit offsets are checked without normalization', () => {
  for (const value of ['2026-02-29T00:00:00Z', '2026-04-31T00:00:00Z',
    '2026-08-20T24:00:00Z', '2026-08-20T09:00:60Z', '2026-08-20T09:00:00',
    '2026-08-20', '2026-08-20T09:00:00-00:00',
    '2026-08-20T09:00:00+14:01', '2026-08-20T09:00:00+08:99']) {
    assert.equal(timestamp(value), null, value);
  }
  assert.equal(timestamp('2024-02-29T08:00:00+08:00'), Date.parse('2024-02-29T00:00:00Z'));
  assert.equal(formatDate('2026-08-20T09:00:00Z', 'Asia/Singapore'),
    '20 Aug 2026 17:00:00 Asia/Singapore (UTC+08:00; 2026-08-20T09:00:00.000Z)');
  assert.equal(formatDate('invalid'), 'UNKNOWN');
  assert.equal(formatDate('2026-08-20T09:00:00Z', 'Not/AZone'), 'UNKNOWN');
  assert.equal(endAt('invalid', 12), '');
});

test('formatted timestamps distinguish repeated wall-clock times across a DST fold', () => {
  assert.equal(formatDate('2026-10-25T00:30:00Z', 'Europe/London'),
    '25 Oct 2026 01:30:00 Europe/London (UTC+01:00; 2026-10-25T00:30:00.000Z)');
  assert.equal(formatDate('2026-10-25T01:30:00Z', 'Europe/London'),
    '25 Oct 2026 01:30:00 Europe/London (UTC+00:00; 2026-10-25T01:30:00.000Z)');
});

test('source links exclude active schemes, credentials, private literals, and custom ports', () => {
  for (const value of ['javascript:alert(1)', 'data:text/html,x', 'http://example.com',
    'https://user:password@example.com', 'https://127.0.0.1', 'https://[::1]',
    'https://2130706433', 'https://host.internal', 'https://host.local',
    'https://source.example', 'https://evidence.source.example',
    'https://source.onion', 'https://router.home.arpa', 'https://anything.alt',
    'https://source.c', 'https://source.123', 'https://source.xn--a',
    'https://example.com:8443', 'https://example.com/\npath', '//example.com']) {
    assert.equal(safeSourceUrl(value), null, value);
  }
  assert.equal(safeSourceUrl('https://www.iana.org/' + '\ud800'), null);
  assert.equal(safeSourceUrl('https://www.iana.org/' + '\u0085'), null);
  assert.equal(safeSourceUrl('https://www.iana.org/domains/reserved#example'),
    'https://www.iana.org/domains/reserved#example');
  assert.equal(safeSourceUrl('https://例え.com/café'), 'https://xn--r8jz45g.com/caf%C3%A9');
  assert.equal(safeSourceUrl('https://例え.みんな/証拠'),
    'https://xn--r8jz45g.xn--q9jyb4c/%E8%A8%BC%E6%8B%A0');
});

test('look-ahead evidence, duplicate sources, invalid zones, and future reviews fail', () => {
  rejectMutations([
    p => { p.sources[0].publishedAt = '2026-08-20T08:40:00Z'; },
    p => { p.sources[0].capturedAt = '2026-08-20T09:01:00Z'; },
    p => { p.sources[0].publishedAt = '2026-08-21T00:00:00Z'; },
    p => { p.sources[1].id = p.sources[0].id; },
    p => { p.reference.timezone = 'Not/AZone'; },
    p => { p.riskReview.reviewedAt = '2026-08-20T08:59:00Z'; },
    p => { p.riskReview.reviewedAt = '2026-08-20T11:00:00Z'; },
  ]);
  // A numeric UTC offset is not an IANA name. Newer Intl builds accept one as a
  // timeZone and older ones throw, so the same packet must not depend on the runtime.
  for (const zone of ['+05:30', '-08:00', '+0530', '-08', '\u221205:30', '\u221208']) {
    const offsetZone = examplePacket(); offsetZone.reference.timezone = zone;
    assert.deepEqual(validate(offsetZone).errors, [{ path: 'reference.timezone', message: 'Use an IANA timezone such as UTC or Asia/Singapore.' }], zone);
  }
  for (const zone of ['UTC', 'Asia/Singapore', 'America/Argentina/Buenos_Aires', 'Etc/GMT-14']) {
    const namedZone = examplePacket(); namedZone.reference.timezone = zone;
    assert.equal(validate(namedZone).valid, true, zone);
  }
  const exampleAsResearch = examplePacket(); exampleAsResearch.kind = 'research';
  assert.equal(validate(exampleAsResearch).complete, false);
  const noPrimary = research(); noPrimary.sources.forEach(source => { source.type = 'secondary'; });
  assert.equal(validate(noPrimary).chartEligible, false);
});

test('reordered query parameters cannot be recorded as separate evidence', () => {
  const reordered = research();
  reordered.sources[0].url = 'https://www.iana.org/domains/reserved?b=2&a=1';
  reordered.sources[1].url = 'https://www.iana.org/domains/reserved?a=1&b=2#section';
  const duplicate = validate(reordered);
  assert.equal(duplicate.valid, false);
  assert.equal(duplicate.chartEligible, false);
  assert.ok(duplicate.errors.some(issue => issue.path === 'sources[1].url'
    && issue.message.includes('sources[0].url')
    && issue.message.includes('duplicates')), duplicate.errors.map(issue => issue.message).join('\n'));

  const repeatedKeys = research();
  repeatedKeys.sources[0].url = 'https://www.iana.org/domains/reserved?a=2&b=1&a=1';
  repeatedKeys.sources[1].url = 'https://www.iana.org/domains/reserved?b=1&a=1&a=2';
  assert.equal(validate(repeatedKeys).valid, false);

  const decoded = research();
  decoded.sources[0].url = 'https://www.iana.org/domains/reserved?b=%62&a=1';
  decoded.sources[1].url = 'https://www.iana.org/domains/reserved?a=1&b=b';
  assert.equal(validate(decoded).valid, false);

  for (const [first, second] of [['?a=1', '?a=1&'], ['?a=1&b=2', '?b=2&&a=1'], ['?&a=1', '?a=1'], ['?', '?&']]) {
    const emptyPairs = research();
    emptyPairs.sources[0].url = 'https://www.iana.org/domains/reserved' + first;
    emptyPairs.sources[1].url = 'https://www.iana.org/domains/reserved' + second;
    const report = validate(emptyPairs);
    assert.equal(report.valid, false, first + ' vs ' + second);
    assert.ok(report.errors.some(issue => issue.path === 'sources[1].url'
      && issue.message.includes('duplicates sources[0].url')), first + ' vs ' + second);
  }
  const valueless = research();
  valueless.sources[0].url = 'https://www.iana.org/domains/reserved?a';
  valueless.sources[1].url = 'https://www.iana.org/domains/reserved?a=';
  assert.equal(validate(valueless).chartEligible, true, 'a value-less key is not an empty value');
  // Packets saved before this rule keep validating unless two sources collapse into one:
  // an empty pair on a single source is accepted and its spelling is kept.
  const trailing = research();
  trailing.sources[0].url = 'https://www.iana.org/domains/reserved?a=1&&';
  const kept = parsePacket(JSON.stringify(trailing));
  assert.equal(validate(kept).chartEligible, true, 'an empty pair on a single source stays valid');
  assert.equal(kept.sources[0].url, 'https://www.iana.org/domains/reserved?a=1&&');

  const distinct = research();
  distinct.sources[0].url = 'https://www.iana.org/domains/reserved?a=1&b=2';
  distinct.sources[1].url = 'https://www.iana.org/domains/reserved?a=1&b=3';
  assert.equal(validate(distinct).chartEligible, true, 'different query values stay distinct');
  const emptyQuery = research();
  emptyQuery.sources[0].url = 'https://www.iana.org/domains/reserved';
  emptyQuery.sources[1].url = 'https://www.iana.org/domains/reserved?';
  assert.equal(validate(emptyQuery).chartEligible, true, 'an empty query is not the bare path');
});

test('canonical duplicate source URLs cannot inflate evidence coverage', () => {
  const duplicatePairs = [
    ['https://www.iana.org/domains/reserved', 'HTTPS://WWW.IANA.ORG/domains/reserved'],
    ['https://www.iana.org/domains/reserved', 'https://www.iana.org:443/domains/reserved'],
    ['https://www.iana.org/domains/reserved', 'https://www.iana.org/a/../domains/reserved'],
    ['https://www.iana.org/domains/reserved', 'https://www.iana.org/domains/%72eserved'],
    ['https://www.iana.org/domains/reserved#first', 'https://www.iana.org/domains/reserved#second'],
    ['https://www.iana.org/domains/reserved?', 'https://www.iana.org/domains/reserved?#fragment'],
  ];
  for (const [first, second] of duplicatePairs) {
    const packet = research();
    packet.sources[0].url = first;
    packet.sources[1].url = second;
    const report = validate(packet);
    assert.equal(report.valid, false, second);
    assert.equal(report.chartEligible, false, second);
    assert.ok(report.errors.some(issue => issue.path === 'sources[1].url'
      && issue.message.includes('sources[0].url')
      && issue.message.includes('sources[1].url')), second);
  }

  for (const second of [
    'https://www.iana.org/domains/other',
    'https://www.iana.org/domains/reserved?',
    'https://www.iana.org/domains/reserved?#fragment',
    'https://www.iana.org/domains/reserved?view=other',
    'https://www.iana.org/domains%2Freserved',
  ]) {
    const packet = research();
    packet.sources[0].url = 'https://www.iana.org/domains/reserved';
    packet.sources[1].url = second;
    assert.equal(validate(packet).chartEligible, true, second);
  }
});

test('the four horizons share one exact cutoff, order, and duration, and expire', () => {
  const packet = research();
  assert.equal(validate(packet).chartEligible, true);
  assert.deepEqual(packet.horizons.map(item => item.endAt),
    HORIZONS.map(item => endAt(packet.reference.capturedAt, item.hours)));
  rejectMutations([p => p.horizons.pop(), p => p.horizons.reverse(),
    p => { p.horizons[1].id = '12h'; }, p => { p.horizons[0].endAt = '2026-08-20T21:00:01Z'; }]);
  const expired = validatePacket(packet, Date.parse('2026-08-20T21:00:00Z'));
  assert.equal(expired.valid, true);
  assert.equal(expired.chartEligible, false);
  assert.ok(expired.gaps.some(item => item.message.includes('elapsed')));
  assert.equal(validatePacket(examplePacket(), Date.parse('2030-01-01T00:00:00Z')).chartEligible, true);
});

test('scenario partitions cover zero through the unbounded tail without gaps or overlaps', () => {
  const mutations = [
    s => { s[0].lower = 1; }, s => { s[0].upper = 0; }, s => { s[1].lower += 1; },
    s => { s[1].lower -= 1; }, s => { s[1].upper = s[1].lower; },
    s => { s[2].upper = 1e12; }, s => { s[2].lower = Infinity; }, s => { s[0].label = 'Bull'; },
  ];
  rejectMutations(mutations.map(mutate => packet => mutate(packet.horizons[0].scenarios)));
  assert.equal(intervalLabel({ lower: 0, upper: 94 }), '0 ≤ price < 94');
  assert.equal(intervalLabel({ lower: 106, upper: null }), '106 ≤ price');
});

test('percentage arithmetic uses exact hundredths and refuses near-100 totals', () => {
  for (const probabilities of [[25.000000005, 50, 25], [33.33, 33.33, 33.33],
    [25, 50, 24.99], [25, 50, 25.01], [NaN, 50, 50], ['25', 50, 25], [-1, 51, 50]]) {
    const packet = research();
    packet.horizons[0].scenarios.forEach((s, i) => { s.probability = probabilities[i]; });
    assert.equal(validate(packet).valid, false, String(probabilities));
  }
  for (const probabilities of [[33.33, 33.33, 33.34], [0, 100, 0], [12.34, 43.21, 44.45]]) {
    const packet = research();
    packet.horizons[0].scenarios.forEach((s, i) => { s.probability = probabilities[i]; });
    assert.equal(validate(packet).complete, true, String(probabilities));
    assert.equal(validate(packet).horizonChecks[0].total, 100);
  }
});

test('incomplete horizons require a reason and cannot carry probability guesses', () => {
  const packet = research();
  packet.horizons[0] = { ...packet.horizons[0], status: 'incomplete', gapReason: 'Insufficient observations', scenarios: [] };
  assert.equal(validate(packet).valid, true);
  assert.equal(validate(packet).chartEligible, false);
  packet.horizons[0].gapReason = '';
  assert.equal(validate(packet).valid, false);
  packet.horizons[0].gapReason = 'Missing';
  packet.horizons[0].scenarios = examplePacket().horizons[0].scenarios;
  assert.equal(validate(packet).valid, false);
});

test('all five review assertions and a consistent disposition are required for charts', () => {
  rejectMutations([
    p => { p.riskReview.status = 'pending'; }, p => { p.riskReview.status = 'repair'; },
    p => { p.riskReview.status = 'withhold'; }, p => { p.riskReview.assertions.pop(); },
    p => { p.riskReview.assertions[0].result = 'FAIL'; },
    p => { p.riskReview.assertions[0].result = 'UNKNOWN'; },
    p => { p.riskReview.assertions[0].evidence = ''; }, p => { p.riskReview.assertions[0].repair = ''; },
    p => { p.riskReview.sourceIds = []; }, p => { p.riskReview.reviewer = ''; },
  ], true);
  const passed = research(); passed.unknowns = []; passed.riskReview.status = 'deliver';
  passed.riskReview.assertions.forEach(a => { a.result = 'PASS'; a.repair = ''; });
  assert.equal(validate(passed).chartEligible, true);
  passed.riskReview.assertions[0].result = 'WARN';
  assert.equal(validate(passed).valid, false);
});

test('a warning disposition identifies a warning assertion or unresolved unknown', () => {
  const packet = research();
  packet.unknowns = [];
  packet.riskReview.status = 'deliver_with_warning';
  packet.riskReview.assertions.forEach(assertion => { assertion.result = 'PASS'; assertion.repair = ''; });
  assert.equal(validate(packet).valid, false);
  assert.ok(validate(packet).errors.some(issue => issue.path === 'riskReview.status'));

  packet.unknowns = ['A material input remains unresolved.'];
  assert.equal(validate(packet).chartEligible, true);
  packet.unknowns = [];
  packet.riskReview.assertions[0].result = 'WARN';
  packet.riskReview.assertions[0].repair = 'Monitor the unresolved warning.';
  assert.equal(validate(packet).chartEligible, true);
});

test('reviewer aliases, source coverage, assertion IDs, and method samples are checked', () => {
  rejectMutations([
    p => { p.riskReview.reviewer = ' ' + p.preparedBy.toUpperCase() + ' '; },
    p => { p.riskReview.sourceIds.push(p.riskReview.sourceIds[0]); },
    p => { p.riskReview.sourceIds[0] = 'missing-source'; },
    p => { p.riskReview.assertions[1].id = p.riskReview.assertions[0].id; },
    p => { p.riskReview.assertions[0].id = 'fake-assertion'; },
  ]);
  const empirical = research(); empirical.method.basis = 'empirical';
  assert.equal(validate(empirical).chartEligible, false);
  empirical.method.sampleSize = 120;
  assert.equal(validate(empirical).chartEligible, true);
});

test('the chart helper validates actual inputs, never a caller-supplied verdict', () => {
  assert.deepEqual(chartThresholds(examplePacket(), NOW), [
    { id: '12h', bearBaseBoundary: 94, baseBullBoundary: 106 },
    { id: '24h', bearBaseBoundary: 90, baseBullBoundary: 112 },
    { id: '3d', bearBaseBoundary: 84, baseBullBoundary: 121 },
    { id: '7d', bearBaseBoundary: 74, baseBullBoundary: 138 },
  ]);
  assert.deepEqual(chartThresholds(blankPacket(), { chartEligible: true }), []);
  assert.equal(validatePacket(examplePacket(), NaN).valid, false);
});

test('price display preserves tiny and large prices; returns disclose rounding', () => {
  for (const value of [4e-9, 1.234567891234e-8, .0000123456789, 999999999999.125, 1e12]) {
    assert.equal(Number(formatPrice(value).replaceAll(',', '')), value);
  }
  assert.equal(formatPrice(null), 'UNKNOWN');
  assert.equal(formatPrice(Infinity), 'UNKNOWN');
  assert.equal(returnLabel({ lower: 0, upper: 94 }, 100), '≈ -100% to below -6%');
});

test('Markdown includes evidence and gaps while escaping imported markup', () => {
  const packet = research();
  packet.thesis = '\t~~~\n- item\n---\n1. numbered\n<img src=x onerror=alert(1)> [click](javascript:alert(1)) | # Heading';
  const markdown = exportMarkdown(packet, NOW);
  for (const text of ['Evidence and review identity are unverified', '\\~\\~\\~ \\- item \\-\\-\\- 1\\. numbered', '\\<img', '\\[click\\]',
    'Asset name: Demonstration asset', 'Captured:', '2026\\-08\\-20T09\\:00\\:00\\.000Z',
    'Reviewed source IDs: example\\-upgrade, example\\-activity', '## 12 hours', '## 7 days', 'authority']) assert.ok(markdown.includes(text), text);
  assert.doesNotMatch(markdown, /(^|[^\\])<img/);
  assert.doesNotMatch(markdown, /\n(?:~~~|---|- item| {4})/);
  const incomplete = exportMarkdown(blankPacket(), NOW);
  assert.ok(incomplete.includes('INCOMPLETE'));
  assert.ok(incomplete.includes('UNKNOWN'));
  packet.horizons[0].scenarios[0].probability = 99;
  assert.throws(() => exportMarkdown(packet, NOW), /structural errors/);
});

test('bounded issue samples report exact totals and Markdown discloses omitted gaps', () => {
  const packet = research();
  packet.sources = Array.from({ length: 32 }, (_, index) => ({
    id: 'source-' + index, title: '', url: 'https://www.iana.org/source/' + index,
    type: 'primary', publishedAt: '', capturedAt: '', claim: '', excerpt: '',
  }));
  packet.riskReview = blankPacket().riskReview;
  const report = validate(packet);
  assert.equal(report.valid, true);
  assert.equal(report.gaps.length, 80);
  assert.equal(report.gapCount, 161);
  assert.equal(report.omittedIssueCounts.gaps, 81);
  assert.equal(report.errorCount, 0);
  assert.equal(report.warningCount, 1);
  assert.equal(report.issuesTruncated, true);
  const markdown = exportMarkdown(packet, NOW);
  assert.ok(markdown.includes('81 additional validation gaps omitted from this bounded list'));
  assert.ok(markdown.includes('161 total'));

  const broken = research();
  broken.sources = Array.from({ length: 32 }, (_, index) => ({
    id: 'invalid id ' + index, title: 1, url: 'http://localhost/' + index,
    type: 'unsupported', publishedAt: 'invalid', capturedAt: 'invalid', claim: false, excerpt: null,
  }));
  broken.riskReview = blankPacket().riskReview;
  const errors = validate(broken);
  assert.equal(errors.valid, false);
  assert.equal(errors.errors.length, 80);
  assert.equal(errors.errorCount, 256);
  assert.equal(errors.omittedIssueCounts.errors, 176);
  assert.equal(errors.gapCount, 2);
  assert.equal(errors.warningCount, 1);
  assert.equal(errors.issuesTruncated, true);
});

test('sparse arrays, nonnumeric clocks, and oversized object packets fail closed', () => {
  for (const field of ['horizons', 'sources', 'risks', 'unknowns']) {
    const packet = research(); packet[field] = new Array(field === 'horizons' ? 4 : 1);
    assert.equal(validate(packet).valid, false, field);
    assert.deepEqual(chartThresholds(packet, NOW), []);
  }
  const sparse = research();
  sparse.horizons[0].scenarios.pop();
  sparse.horizons[0].scenarios.length = 3;
  sparse.horizons[0].scenarios[0].probability = 50;
  sparse.horizons[0].scenarios[1].probability = 50;
  assert.equal(validate(sparse).valid, false);
  for (const clock of [Symbol('now'), 1n, null, {}, '2026-08-20']) {
    assert.equal(validatePacket(examplePacket(), clock).valid, false);
  }
  const huge = research();
  huge.sources = Array.from({ length: 32 }, (_, i) => ({ ...huge.sources[0], id: 'source-' + i, claim: 'a'.repeat(5000), excerpt: 'b'.repeat(5000) }));
  huge.riskReview.sourceIds = huge.sources.map(source => source.id);
  assert.ok(validate(huge).errors.some(item => item.path === 'packet'));
});

test('hidden formatting and normalized self-review aliases are rejected', () => {
  for (const value of ['A\u200Blice', 'Alice\u202E', 'Alice\u00AD', 'Alice\u0600', 'Alice\u034F', 'Alice\uFE0F']) {
    const packet = research(); packet.riskReview.reviewer = value;
    assert.equal(validate(packet).valid, false);
  }
  const hiddenOnly = research(); hiddenOnly.thesis = '\u034F';
  assert.equal(validate(hiddenOnly).valid, false);
  const packet = research(); packet.preparedBy = 'Alice'; packet.riskReview.reviewer = 'Ａｌｉｃｅ';
  assert.equal(validate(packet).valid, false);
  for (const reviewer of ['Alice  Smith', 'Alice\tSmith', 'Alice\nSmith', 'Alice\u00a0\u202fSmith']) {
    const spaced = research(); spaced.preparedBy = 'Alice Smith'; spaced.riskReview.reviewer = reviewer;
    assert.equal(validate(spaced).valid, false, JSON.stringify(reviewer));
  }
  packet.riskReview.reviewer = 'Independent reviewer';
  packet.sources[0].title = 'Official \u202Esource\u202C';
  assert.equal(validate(packet).valid, false);
  packet.sources[0].title = 'Official source';
  packet.thesis = '\ud800';
  assert.equal(validate(packet).valid, false);
  packet.thesis = 'Well-formed thesis';
  packet.sources[0].url = 'https://www.iana.org/' + '\ud800';
  assert.equal(validate(packet).valid, false);
  assert.equal(safeSourceUrl('https://foo..bar.com/x'), null);
  assert.equal(safeSourceUrl('https://foo.-bar.com/x'), null);
});

test('editor-bound text rejects line endings its controls cannot preserve', () => {
  for (const mutate of [
    packet => { packet.asset.name = 'Bitcoin\nCash'; },
    packet => { packet.asset.venue = 'Venue\rComposite'; },
    packet => { packet.preparedBy = 'Researcher\nAlias'; },
    packet => { packet.sources[0].title = 'Source\nTitle'; },
    packet => { packet.riskReview.reviewer = 'Review\nAlias'; },
  ]) {
    const packet = research(); mutate(packet);
    assert.equal(validate(packet).valid, false);
  }
  const packet = research(); packet.sources[0].excerpt = 'First line\r\nSecond line';
  assert.equal(validate(packet).valid, false);
});

test('overflowing derived returns stay explicitly unknown instead of showing infinity', () => {
  assert.equal(returnLabel({ lower: 94, upper: 106 }, Number.MIN_VALUE), 'UNKNOWN (numeric overflow)');
  assert.equal(returnLabel({ lower: 0, upper: Number.MIN_VALUE }, Number.MIN_VALUE), '≈ -100% to below 0%');
});

test('encoded source labels are checked even when the URL parser accepts invalid Punycode', t => {
  const NativeURL = URL;
  const invalid = ['https://source.xn--a', 'https://source.xn--b', 'https://xn--a.source.com',
    'https://source.xn--ib9b', 'https://source.xn--zug', 'https://source.xn--266c',
    'https://source.xn--6a', 'https://source.xn--0', 'https://source.xn--' + 'z'.repeat(40)];
  t.mock.method(globalThis, 'URL', class extends NativeURL {
    constructor(value) {
      if (invalid.includes(value)) {
        super('https://source.com');
        Object.defineProperties(this, { hostname: { value: value.slice(8) }, href: { value: value + '/' } });
      } else super(value);
    }
  });
  for (const value of invalid) assert.equal(safeSourceUrl(value), null, value);
});

test('percent-encoded controls and invalid UTF-8 cannot hide in a source URL', () => {
  for (const value of [
    'https://www.iana.org/%00',
    'https://www.iana.org/a%0Ab',
    'https://www.iana.org/a%09b',
    'https://www.iana.org/a%7Fb',
    'https://www.iana.org/a%C2%85b',
    'https://www.iana.org/%E2%80%8B',
    'https://www.iana.org/%E2%80%AE',
    'https://www.iana.org/a%E2%80%A8b',
    'https://www.iana.org/a\u2028b',
    'https://www.iana.org/a%20b',
    'https://www.iana.org/%EF%BB%BF',
    'https://www.iana.org/%C0%AF',
    'https://www.iana.org/%FF',
  ]) assert.equal(safeSourceUrl(value), null, value);
  assert.equal(safeSourceUrl('https://www.iana.org/domains/%72eserved'), 'https://www.iana.org/domains/%72eserved');
  assert.equal(safeSourceUrl('https://www.iana.org/caf%C3%A9'), 'https://www.iana.org/caf%C3%A9');
  const packet = research();
  packet.sources[0].url = 'https://www.iana.org/domains/reserved%E2%80%8B';
  assert.equal(validate(packet).valid, false);
});

test('required text rejects unicode line and paragraph separators', () => {
  for (const separator of ['\u2028', '\u2029']) {
    for (const mutate of [
      packet => { packet.preparedBy = 'Ada' + separator + 'Lovelace'; },
      packet => { packet.asset.name = 'Name' + separator + 'Line'; },
      packet => { packet.sources[0].title = 'Official' + separator + 'source'; },
      packet => { packet.thesis = 'Line one' + separator + 'line two'; },
      packet => { packet.risks = ['market' + separator + 'gap']; },
    ]) {
      const packet = research();
      mutate(packet);
      assert.equal(validate(packet).valid, false, JSON.stringify(separator));
    }
  }
  const multiline = research();
  multiline.thesis = 'Line one\nline two';
  assert.equal(validate(multiline).valid, true);
});

test('confusable reviewer aliases cannot pass as an independent review', () => {
  for (const reviewer of ['\u0410lex', '\u0406ndependent', 'B\u039Fb']) {
    const packet = research();
    packet.preparedBy = reviewer === '\u0406ndependent' ? 'Independent' : reviewer === 'B\u039Fb' ? 'Bob' : 'Alex';
    packet.riskReview.reviewer = reviewer;
    assert.equal(validate(packet).valid, false, JSON.stringify(reviewer));
    assert.ok(validate(packet).errors.some(issue => issue.path === 'riskReview.reviewer'), JSON.stringify(reviewer));
  }
  const distinct = research();
  distinct.preparedBy = 'Alex';
  distinct.riskReview.reviewer = 'Independent reviewer';
  assert.equal(validate(distinct).chartEligible, true);
});

test('internationalized sources retain canonical Unicode and ACE spellings', () => {
  for (const host of ['例え.みんな', 'bücher.de', 'mañana.com', 'παράδειγμα.δοκιμή', 'مثال.إختبار', 'пример.рф', '例子.中国', '실례.한국', '例え.テスト', '日本語.jp', '💩.la']) {
    const canonical = new URL('https://' + host + '/evidence').href;
    assert.equal(safeSourceUrl('https://' + host + '/evidence'), canonical, host);
    assert.equal(safeSourceUrl(canonical), canonical, host);
  }
});

test('object keys that match under NFC are duplicates', () => {
  assert.throws(() => parsePacket('{"caf\\u00e9":1,"cafe\\u0301":2}'), /Duplicate object key/);
  assert.equal(parsePacket('{"cafe\\u0301":1}')['cafe\u0301'], 1);
  assert.throws(() => parsePacket('{"a":1,"\\u0061":2}'), /Duplicate object key/);
});

test('duplicate-key detection stays linear on a wide object', () => {
  const text = '{' + Array.from({ length: 9990 }, (_, index) => '"k' + index + '":0').join(',') + '}';
  const started = performance.now();
  const parsed = parsePacket(text);
  const elapsed = performance.now() - started;
  assert.equal(Object.keys(parsed).length, 9990);
  assert.ok(elapsed < 1000, 'parsing 9,990 keys took ' + elapsed.toFixed(0) + ' ms');
  assert.throws(() => parsePacket('{"é":1,"é":2}'), /Duplicate object key/);
  assert.throws(() => parsePacket('{"a":1,"a":2}'), /Duplicate object key/);
  assert.throws(() => parsePacket('{"k0":0,"k1":0,"k0":0}'), /Duplicate object key/);
});

test('canonically equivalent Unicode in a source URL is one source', () => {
  for (const [first, second] of [
    ['https://www.iana.org/caf%C3%A9', 'https://www.iana.org/cafe%CC%81'],
    ['https://www.iana.org/q?name=caf%C3%A9', 'https://www.iana.org/q?name=cafe%CC%81'],
  ]) {
    const packet = research();
    packet.sources[0].url = first;
    packet.sources[1].url = second;
    const report = validate(packet);
    assert.equal(report.valid, false, second);
    assert.ok(report.errors.some(issue => issue.path === 'sources[1].url' && issue.message.includes('duplicates')), second);
  }
  const distinct = research();
  distinct.sources[0].url = 'https://www.iana.org/caf%C3%A9';
  distinct.sources[1].url = 'https://www.iana.org/cafe';
  assert.equal(validate(distinct).chartEligible, true);
});

test('unicode noncharacters are rejected in text and source URLs', () => {
  for (const value of ['\uFFFE', '\uFFFF', '\uFDD0', '\u{10FFFF}']) {
    const packet = research();
    packet.thesis = 'Note ' + value;
    assert.equal(validate(packet).valid, false, value.codePointAt(0).toString(16));
    assert.equal(safeSourceUrl('https://www.iana.org/a' + value), null, value.codePointAt(0).toString(16));
  }
  assert.equal(safeSourceUrl('https://www.iana.org/a%EF%BF%BE'), null);
  assert.equal(validate(research()).chartEligible, true);
});

test('mixed-script source hosts are rejected', () => {
  for (const value of [
    'https://ex\u0430mple.com/a',
    'https://xn--exmple-4nf.com/a',
    'https://ex\u03B1mple.com/evidence',
  ]) assert.equal(safeSourceUrl(value), null, value);
  assert.notEqual(safeSourceUrl('https://\u043f\u0440\u0438\u043c\u0435\u0440.\u0440\u0444/a'), null);
  assert.equal(safeSourceUrl('https://www.iana.org/domains/reserved'), 'https://www.iana.org/domains/reserved');
});

test('raw and percent-encoded non-separator characters are one source', () => {
  for (const [first, second] of [
    ['https://www.iana.org/q?a=%2B', 'https://www.iana.org/q?a=+'],
    ['https://www.iana.org/a%5Bb%5D', 'https://www.iana.org/a[b]'],
    ['https://www.iana.org/q?a=%21', 'https://www.iana.org/q?a=!'],
  ]) {
    const packet = research();
    packet.sources[0].url = first;
    packet.sources[1].url = second;
    const report = validate(packet);
    assert.equal(report.valid, false, second);
    assert.ok(report.errors.some(issue => issue.path === 'sources[1].url' && issue.message.includes('duplicates')), second);
  }
  for (const second of [
    'https://www.iana.org/domains%2Freserved',
    'https://www.iana.org/q?a=%26',
    'https://www.iana.org/q?a%3Db',
  ]) {
    const packet = research();
    packet.sources[0].url = second.startsWith('https://www.iana.org/q')
      ? 'https://www.iana.org/q?a=&' : 'https://www.iana.org/domains/reserved';
    if (second.includes('%3D')) packet.sources[0].url = 'https://www.iana.org/q?a=b';
    if (second.includes('%26')) packet.sources[0].url = 'https://www.iana.org/q?a=&';
    packet.sources[1].url = second;
    assert.equal(validate(packet).chartEligible, true, second);
  }
});

// Regression guard. rejectMutations only asks whether a mutated packet is still
// valid or chart eligible, and most packets it builds break more than one rule,
// so deleting a single rule left the suite green for twenty of the validator's
// checks. Among them: a deliver disposition with unresolved unknowns reached the
// chart, an assertion result outside PASS/WARN/FAIL/UNKNOWN cleared the gate, a
// complete horizon could drop its Bull interval, and a lowercase symbol or a
// negative reference price validated. Each case starts from a packet without the
// issue, breaks one thing, and requires that rule's issue at its own path.
test('each validation rule reports its own issue at its own path', () => {
  const delivered = () => {
    const packet = research(); packet.unknowns = []; packet.riskReview.status = 'deliver';
    packet.riskReview.assertions.forEach(assertion => { assertion.result = 'PASS'; assertion.repair = ''; });
    return packet;
  };
  const cases = [
    ['errors', 'asset.symbol', p => { p.asset.symbol = 'demo'; }],
    ['errors', 'asset.quoteCurrency', p => { p.asset.quoteCurrency = 'usd'; }],
    ['errors', 'reference.price', p => { p.reference.price = -100; }],
    ['errors', 'reference.price', p => { p.reference.price = 0; }],
    ['errors', 'method.basis', p => { p.method.basis = 'intuition'; p.method.sampleSize = 10; }],
    ['errors', 'method.sampleSize', p => { p.method.basis = 'empirical'; p.method.sampleSize = 1.5; }],
    ['errors', 'method.sampleSize', p => { p.method.basis = 'empirical'; p.method.sampleSize = 0; }],
    ['errors', 'sources[1].id', p => { p.sources[1].id = p.sources[0].id; }],
    ['errors', 'horizons[0].endAt', p => { p.horizons[0].endAt = 'soon'; }],
    ['errors', 'horizons[0].status', p => { p.horizons[0].status = 'done'; }],
    ['errors', 'horizons[0].scenarios', p => {
      const bull = p.horizons[0].scenarios.pop(); p.horizons[0].scenarios[1].probability += bull.probability;
    }],
    ['errors', 'horizons[0].gapReason', p => { p.horizons[0].gapReason = 'Liquidity data is still missing.'; }],
    ['errors', 'horizons[0].scenarios[1].upper', p => {
      p.horizons[0].scenarios[1].upper = 90; p.horizons[0].scenarios[2].lower = 90;
    }],
    ['errors', 'horizons[0].scenarios[0].probability', p => {
      p.horizons[0].scenarios[0].probability = 150; p.horizons[0].scenarios[1].probability = -50; p.horizons[0].scenarios[2].probability = 0;
    }],
    ['errors', 'horizons[0].scenarios[0].probability', p => {
      p.horizons[0].scenarios[0].probability = 25.004; p.horizons[0].scenarios[1].probability = 49.996;
    }],
    ['errors', 'horizons[0].scenarios[0].confidence', p => { p.horizons[0].scenarios[0].confidence = 'certain'; }],
    ['errors', 'riskReview.status', p => { p.riskReview.status = 'approved'; }],
    ['errors', 'riskReview.assertions[0].result', p => { p.riskReview.assertions[0].result = 'OK'; }, delivered],
    ['errors', 'riskReview.assertions[0].severity', p => { p.riskReview.assertions[0].severity = 'critical'; }],
    ['gaps', 'risks', p => { p.risks = []; }],
    ['gaps', 'sources', p => { p.sources = []; p.riskReview.sourceIds = []; }],
    ['gaps', 'horizons[0].endAt', p => { p.horizons[0].endAt = ''; }],
    ['gaps', 'riskReview', p => { p.riskReview.status = 'repair'; }],
    ['gaps', 'riskReview', p => { p.riskReview.status = 'withhold'; }],
    ['gaps', 'riskReview', p => { p.unknowns = ['A material input remains unresolved.']; }, delivered],
  ];
  for (const [kind, path, mutate, base = research] of cases) {
    const original = base();
    assert.equal(validate(original)[kind].some(issue => issue.path === path), false, 'baseline: ' + path);
    const packet = base(); mutate(packet);
    const report = validate(packet);
    assert.ok(report[kind].some(issue => issue.path === path), mutate.toString());
    assert.equal(report[kind === 'errors' ? 'valid' : 'chartEligible'], false, mutate.toString());
  }
});

// The repair queue and the brief show each gap as 'path: message'. A missing
// publication or review time used to read 'Capture time is UNKNOWN.', naming a
// different field from the one the operator has to fill.
test('a missing time names the field that is missing', () => {
  const messageAt = (packet, path) => validate(packet).gaps.find(issue => issue.path === path)?.message;
  const blank = blankPacket();
  assert.equal(messageAt(blank, 'reference.capturedAt'), 'Capture time is UNKNOWN.');
  const packet = research();
  packet.sources[0].publishedAt = '';
  packet.sources[1].capturedAt = '';
  packet.riskReview.reviewedAt = '';
  assert.equal(messageAt(packet, 'sources[0].publishedAt'), 'Publication time is UNKNOWN.');
  assert.equal(messageAt(packet, 'sources[1].capturedAt'), 'Capture time is UNKNOWN.');
  assert.equal(messageAt(packet, 'riskReview.reviewedAt'), 'Review time is UNKNOWN.');
  assert.equal(validate(packet).chartEligible, false);
});

test('narrow return bands do not collapse into an empty displayed interval', () => {
  assert.equal(returnLabel({ lower: 100.0001, upper: 100.0002 }, 100), '≈ +0.0001% to below +0.0002%');
  assert.equal(returnLabel({ lower: 100.0001, upper: null }, 100), '≈ +0.0001% or higher');
  assert.equal(returnLabel({ lower: 0, upper: Number.MIN_VALUE }, 1), 'Return bounds indistinguishable at numeric precision; use the price interval.');
});
