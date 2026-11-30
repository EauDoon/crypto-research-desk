import { report, inputsByReceipt } from './forecast-ledger.js';
import { scoreProbabilities } from './packet-outcomes.js';
import { timestamp } from './packet-validate.js';

const FORMAT = 'crypto-research-coverage.v1';
const SCALE = 100000000; // Percentages have at most two decimals; squared probabilities use 1e-8 units.
const description = 'Original registrations only, grouped by packet kind and horizon. Unresolved eligible cases can take any of the three registered outcomes, including a zero-probability forecast outcome. The range is a conservative per-case envelope. Extremes need not occur together for shared targets. It is not a confidence interval or a measure of forecasting skill. Local event hashes do not authenticate evidence, identity or time.';

function caseRow(forecast, horizon, spec, validTime) {
  const {state} = horizon;
  const eligibility = !validTime ? 'input_time_mismatch' :
    state === 'late_registration' || state === 'not_matured' ? state : 'eligible';
  const probabilities = spec.scenarios.map(s => s.probability / 100);
  const row = {id:forecast.id,kind:forecast.kind,horizon:horizon.horizon,endAt:horizon.endAt,
    state,eligibility,packetSha256:forecast.packetSha256,probabilities,observedOutcome:null,
    observedBrier:null,lowerBrier:null,upperBrier:null};
  if (eligibility !== 'eligible') return row;
  if (state === 'scored') {
    const score = Math.round(horizon.brier * SCALE) / SCALE;
    return {...row,observedOutcome:horizon.outcome,observedBrier:score,lowerBrier:score,upperBrier:score};
  }
  const losses = probabilities.map((_,outcome) => Math.round(scoreProbabilities(probabilities,outcome).brier * SCALE) / SCALE);
  return {...row,lowerBrier:Math.min(...losses),upperBrier:Math.max(...losses)};
}

function summarize(kind, horizon, rows) {
  let scored = 0, eligible = 0, observed = 0, low = 0, high = 0;
  const excluded = {not_matured:0,late_registration:0,input_time_mismatch:0};
  for (const row of rows) {
    if (row.eligibility !== 'eligible') {
      excluded[row.eligibility]++;
      continue;
    }
    eligible++;
    low += Math.round(row.lowerBrier * SCALE);
    high += Math.round(row.upperBrier * SCALE);
    if (row.observedBrier !== null) {
      scored++;
      observed += Math.round(row.observedBrier * SCALE);
    }
  }
  const denominator = eligible * SCALE;
  // Compare the unrounded totals with 2/3 using exact safe-integer arithmetic.
  let comparison = 'no_eligible_cases';
  if (eligible) {
    if (3 * high < 2 * denominator) comparison = 'below_uniform';
    else if (3 * low > 2 * denominator) comparison = 'above_uniform';
    else if (3 * low === 2 * denominator && high === low) comparison = 'equals_uniform';
    else comparison = 'includes_uniform';
  }
  return {kind,horizon,registered:rows.length,eligible,scored,missing:eligible-scored,excluded,
    observedMeanBrier:scored ? observed / (scored * SCALE) : null,
    lowerMeanBrier:eligible ? low / denominator : null,upperMeanBrier:eligible ? high / denominator : null,
    uniformBrier:2/3,comparison};
}

export async function coverageAudit(ledger, asOf=new Date().toISOString(), now=Date.now()) {
  const audit = await report(ledger,asOf,now);
  const cutoff = timestamp(audit.asOf);
  const events = ledger.events.filter(e => timestamp(e.at) <= cutoff);
  const registrations = new Map(events.filter(e => e.command.type === 'register').map(e => [e.command.id,e.command]));
  const cases = [], buckets = new Map();
  for (const forecast of audit.forecasts) {
    if (forecast.predecessorId !== null) continue;
    const {packet,receipt} = registrations.get(forecast.id);
    const validTime = inputsByReceipt(packet,receipt);
    for (const [i,h] of forecast.horizons.entries()) {
      const row = caseRow(forecast,h,packet.horizons[i],validTime);
      cases.push(row);
      const key = JSON.stringify([row.kind,row.horizon]);
      if (!buckets.has(key)) buckets.set(key,[]);
      buckets.get(key).push(row);
    }
  }
  const groups = Array.from(buckets.values(), rows => summarize(rows[0].kind,rows[0].horizon,rows));
  return {format:FORMAT,asOf:new Date(cutoff).toISOString(),head:events.at(-1)?.hash ?? null,
    eventCount:events.length,groups,cases,limitation:description};
}

function ordered(value) {
  if (Array.isArray(value)) return value.map(ordered);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])]));
  }
  return value;
}

export async function verifyCoverage(ledger, audit, now=Date.now()) {
  if (audit?.format !== FORMAT || timestamp(audit.asOf) === null) throw new Error('Supply a dated coverage audit.');
  const replayed = await coverageAudit(ledger,audit.asOf,now);
  if (replayed.head !== audit.head || replayed.eventCount !== audit.eventCount) {
    throw new Error('The event history at this cutoff differs from the coverage audit.');
  }
  if (JSON.stringify(ordered(replayed)) !== JSON.stringify(ordered(audit))) {
    throw new Error('The coverage audit differs from the recomputed report.');
  }
  return {verified:true,asOf:replayed.asOf,head:replayed.head,eventCount:replayed.eventCount};
}
