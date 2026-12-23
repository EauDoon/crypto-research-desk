import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HORIZONS, MAX_JSON_INPUT_BYTES, SCENARIOS } from '../web/packet-constants.js';
import { blankPacket, endAt } from '../web/packet-format.js';
import { record } from '../web/packet-parse.js';
import { sourceUrlIdentity, timestamp, validatePacket } from '../web/packet-validate.js';
import { checkSpecialist } from './check-specialist.mjs';
import { InputError, readJsonFile, versionLine } from './runtime.mjs';

// Option name -> specialist lane. The header is the one input that is no lane record.
const RECORDS = Object.freeze({ '--quant': 'quant_portfolio', '--regime': 'market_regime', '--diligence': 'fundamental_onchain',
  '--chief': 'chief', '--risk': 'risk_officer' });
const MAX_ENTRIES = 32;
const NARRATIVE = ['thesis', 'disconfirmingEvidence', 'invalidation', 'liquidity'];

function onlyKeys(value, path, allowed) {
  if (!record(value)) throw new InputError('The header ' + path + ' must be an object.');
  const unknown = Object.keys(value).find(key => !allowed.includes(key));
  if (unknown !== undefined) throw new InputError('The header ' + path + ' has an unsupported field. Allowed: ' + allowed.join(', ') + '.');
}

const unique = lists => [...new Set(lists.flatMap(list => list ?? []).filter(entry => entry.trim()))];

// One source record for each page, by the same identity the packet check uses. When two lanes opened the same page, both claims
// and both excerpts stay, each labelled with its own capture time when those times differ. A
// publication date one lane left out is taken from the other; two different dates both stay.
function mergeSources(records) {
  const byUrl = new Map();
  for (const source of records.flatMap(entry => entry.sources ?? [])) {
    const key = sourceUrlIdentity(source.url);
    byUrl.set(key, [...(byUrl.get(key) ?? []), source]);
  }
  return [...byUrl.values()].map((group, index) => {
    const latest = group.reduce((left, right) => (timestamp(right.capturedAt) > timestamp(left.capturedAt) ? right : left));
    const oneCapture = group.every(source => timestamp(source.capturedAt) === timestamp(latest.capturedAt));
    const dated = group.filter(source => source.publishedAt);
    const oneDate = dated.every(source => timestamp(source.publishedAt) === timestamp(dated[0].publishedAt));
    const label = source => [oneCapture ? '' : '[Captured ' + source.capturedAt + '] ', oneDate || !source.publishedAt ? '' : '[Published ' + source.publishedAt + '] '].join('');
    const join = field => unique([group.filter(source => source[field].trim()).map(source => label(source) + source[field])]).join('\n');
    return { id: 'S' + (index + 1), title: latest.title, url: latest.url,
      type: group.every(source => source.type === 'primary') ? 'primary' : 'secondary',
      publishedAt: latest.publishedAt || (dated[0]?.publishedAt ?? ''), capturedAt: latest.capturedAt, claim: join('claim'), excerpt: join('excerpt') };
  });
}

function packetHorizons(horizons, cutoff) {
  return HORIZONS.map(({ id, hours }) => {
    const row = horizons?.find(entry => entry.id === id);
    if (!row || row.incomplete) {
      return { id, endAt: endAt(cutoff, hours), status: 'incomplete', gapReason: row?.gapReason ?? 'No Quant horizon was supplied.', scenarios: [] };
    }
    const lower = [0, row.bearUpper, row.bullLower], upper = [row.bearUpper, row.bullLower, null];
    return { id, endAt: endAt(cutoff, hours), status: 'complete', gapReason: '',
      scenarios: SCENARIOS.map((label, index) => ({ label, lower: lower[index], upper: upper[index], probability: row.probabilities[index],
        driver: row.drivers[index], trigger: row.triggers[index], invalidation: row.invalidations[index], confidence: row.confidence })) };
  });
}

// Joins checked specialist records into one workbench packet. Nothing is invented: a field no
// lane supplied stays blank, so the workbench lists it as a gap.
export function assemblePacket(header, records, now = Date.now()) {
  onlyKeys(header, 'root', ['kind', 'preparedBy', 'asset', 'reference', 'review']);
  onlyKeys(header.asset, 'asset', ['symbol', 'name', 'quoteCurrency', 'venue']);
  onlyKeys(header.reference, 'reference', ['timezone']);
  if (header.review !== undefined) onlyKeys(header.review, 'review', ['reviewer', 'reviewedAt', 'reviewedEverySource']);
  if (!records.quant_portfolio) throw new InputError('A Quant record is required.');
  const failures = Object.entries(records).map(([lane, entry]) => ({ lane, errors: checkSpecialist(lane, entry).errors })).filter(entry => entry.errors.length);
  if (failures.length) return { packet: null, failures };
  const { chief, fundamental_onchain: diligence, market_regime: regime, quant_portfolio: quant, risk_officer: risk } = records;
  const cutoff = quant.cutoff;
  // A Risk record may leave its cutoff out elsewhere. Here it is the only sign of which run was reviewed.
  for (const [lane, entry] of Object.entries(records)) {
    if (entry.cutoff === undefined) failures.push({ lane, errors: [{ path: '/cutoff', rule: 'cutoff-required-to-match-the-run' }] });
    else if (timestamp(entry.cutoff) !== timestamp(cutoff)) failures.push({ lane, errors: [{ path: '/cutoff', rule: 'one-shared-cutoff' }] });
  }
  if (failures.length) return { packet: null, failures };
  // A blank header field never erases what Quant recorded, and a different venue is a different market.
  const venue = String(header.asset.venue ?? '').trim();
  if (venue && quant.venue && venue !== quant.venue.trim()) throw new InputError('The header venue differs from the venue in the Quant record.');
  const packet = blankPacket(), evidence = [regime, diligence, quant, chief].filter(Boolean);
  packet.kind = header.kind ?? 'research';
  packet.preparedBy = header.preparedBy ?? '';
  packet.asset = { ...packet.asset, ...header.asset, venue: venue ? header.asset.venue : quant.venue ?? '' };
  // The price comes only from Quant, so the ranges and the implied returns share one base.
  packet.reference = { ...packet.reference, ...header.reference, price: quant.referencePrice ?? null, capturedAt: cutoff };
  for (const field of NARRATIVE) packet[field] = [chief?.[field], diligence?.[field]].find(value => value?.trim()) ?? '';
  packet.risks = unique([chief?.risks, diligence?.risks]);
  packet.unknowns = unique([...evidence, risk].map(entry => entry?.unknowns));
  packet.method = { ...packet.method, ...quant.method };
  packet.sources = mergeSources(evidence);
  for (const list of ['risks', 'unknowns', 'sources']) {
    if (packet[list].length > MAX_ENTRIES) throw new InputError('The records hold more than ' + MAX_ENTRIES + ' ' + list + '. Shorten them to the material entries.');
  }
  packet.horizons = packetHorizons(quant.horizons, cutoff);
  if (risk) {
    // Reviewer coverage is the reviewer's own statement, so it comes only from the header.
    packet.riskReview = { status: risk.delivery, reviewer: header.review?.reviewer ?? '', reviewedAt: header.review?.reviewedAt ?? '',
      notes: risk.notes, sourceIds: header.review?.reviewedEverySource === true ? packet.sources.map(source => source.id) : [],
      assertions: packet.riskReview.assertions.map(blank => risk.assertions.find(row => row.id === blank.id)) };
  }
  return { packet, failures: [], report: validatePacket(packet, now) };
}

// Returns { header, files } with one path per lane, or null for unusable arguments.
export function parseArguments(args) {
  const files = {};
  let header = null;
  for (let index = 0; index < args.length; index += 2) {
    const [name, path] = args.slice(index, index + 2);
    if (path === undefined || path.startsWith('--')) return null;
    if (name === '--header' && header === null) header = path;
    else if (Object.hasOwn(RECORDS, name) && !Object.hasOwn(files, RECORDS[name])) files[RECORDS[name]] = path;
    else return null;
  }
  return header !== null && files.quant_portfolio !== undefined ? { header, files } : null;
}

const usage = [
  'Usage: npm run --silent assemble:packet -- --header <header.json> --quant <quant.json>',
  '         [--regime <regime.json>] [--diligence <diligence.json>] [--chief <chief.json>] [--risk <risk.json>] > <packet.json>',
  '       npm run assemble:packet -- --help | --version',
  '',
  'Joins the specialist records of one named-ticker run into one packet for the browser workbench,',
  'offline. Every record is first checked with check:specialist, and all records must state one cutoff.',
  'A field no lane supplied stays blank and is listed as a gap. Sources that open the same page are merged.',
  '',
  'The header holds what no lane records: { "kind": "research", "preparedBy": "", "asset": { "symbol": "",',
  '"name": "", "quoteCurrency": "USD", "venue": "" }, "reference": { "timezone": "UTC" },',
  '"review": { "reviewer": "", "reviewedAt": "", "reviewedEverySource": true } }. Leave review out until',
  'Independent Risk has finished, and set reviewedEverySource only when the reviewer opened every source.',
  '',
  'The reference price and the cutoff come from the Quant record.',
  'The packet goes to standard output and the open gaps to standard error.',
  'Exit codes: 0 packet written, 1 a record or the packet failed its checks, 2 unusable input.',
].join('\n') + '\n';

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const parsed = parseArguments(args);
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    process.stdout.write(usage);
  } else if (args.length === 1 && args[0] === '--version') {
    process.stdout.write(versionLine(fileURLToPath(new URL('..', import.meta.url))) + '\n');
  } else if (!parsed) {
    // The arguments are never echoed: they are local file paths.
    process.stderr.write('Cannot assemble a packet: name --header and --quant, each option at most once.\n\n' + usage);
    process.exitCode = 2;
  } else {
    let reading = 'header';
    try {
      const header = await readJsonFile(parsed.header, MAX_JSON_INPUT_BYTES);
      const records = {};
      for (const [lane, path] of Object.entries(parsed.files)) {
        reading = lane;
        records[lane] = await readJsonFile(path, MAX_JSON_INPUT_BYTES);
      }
      reading = null;
      const { packet, failures, report } = assemblePacket(header, records);
      if (!packet || !report.valid) {
        process.stderr.write(JSON.stringify(packet ? { errors: report.errors } : { records: failures }, null, 2) + '\n');
        process.exitCode = 1;
      } else {
        process.stdout.write(JSON.stringify(packet, null, 2) + '\n');
        process.stderr.write(report.gapCount
          ? 'Packet written with ' + report.gapCount + ' open gaps:\n' + report.gaps.map(gap => '  ' + gap.path + ': ' + gap.message).join('\n') + '\n'
          : 'Packet written with no open gaps. Import it in the workbench; its sources and review are still unverified.\n');
      }
    } catch (error) {
      if (!(error instanceof InputError)) throw error;
      process.stderr.write('Cannot assemble a packet: ' + (reading ? reading + ': ' : '') + error.message + '\n');
      process.exitCode = 2;
    }
  }
}
