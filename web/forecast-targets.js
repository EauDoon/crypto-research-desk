import { scoreProbabilities } from './packet-outcomes.js';

// Checked probabilities are integral basis points; squared losses use 1e-8 units.
export const SCALE = 100000000;

export function compareUniform(low, high, cases) {
  if (!cases) return 'no_eligible_cases';
  const uniformNumerator = 2 * cases * SCALE;
  if (3 * high < uniformNumerator) return 'below_uniform';
  if (3 * low > uniformNumerator) return 'above_uniform';
  if (3 * low === uniformNumerator && low === high) return 'equals_uniform';
  return 'includes_uniform';
}

function evaluateTarget(members) {
  const {symbol,venue,quoteCurrency} = members[0].asset;
  const endAt = new Date(members[0].row.endAt).toISOString();
  const settled = members.filter(m => m.row.state === 'scored');
  const observedPrices = [...new Set(settled.map(m => m.observedPrice))].sort((a,b) => a-b);
  const detail = {symbol,venue,quoteCurrency,endAt,caseIds:members.map(m=>m.row.id),
    scored:settled.length,missing:members.length-settled.length,observedPrices};
  if (observedPrices.length > 1) {
    return {detail:{...detail,status:'inconsistent_evidence',lowerWitnessPrice:null,upperWitnessPrice:null,
      lowerMeanBrier:null,upperMeanBrier:null}};
  }
  // Each lower endpoint enters the next scenario. Sum simultaneous changes
  // before assessing a price, so an impossible intermediate state is never used.
  const changes = new Map();
  for (const {row,spec} of members) {
    let prior = 0;
    for (const [i,scenario] of spec.scenarios.entries()) {
      const loss = Math.round(scoreProbabilities(row.probabilities,i).brier * SCALE);
      changes.set(scenario.lower,(changes.get(scenario.lower) ?? 0) + loss - prior);
      prior = loss;
    }
  }
  const anchor = observedPrices[0];
  let sum = 0, low = Infinity, high = -Infinity, lowerWitnessPrice, upperWitnessPrice;
  for (const price of [...changes.keys()].sort((a,b)=>a-b)) {
    if (anchor !== undefined && price > anchor) break;
    sum += changes.get(price);
    if (sum < low) { low = sum; lowerWitnessPrice = price; }
    if (sum > high) { high = sum; upperWitnessPrice = price; }
  }
  if (anchor !== undefined) {
    low = high = sum;
    lowerWitnessPrice = upperWitnessPrice = anchor;
  }
  const denominator = members.length * SCALE;
  return {low,high,detail:{...detail,status:anchor === undefined ? 'free_price' : 'observed_price',
    lowerWitnessPrice,upperWitnessPrice,lowerMeanBrier:low/denominator,upperMeanBrier:high/denominator}};
}

export function sharedTargetBounds(entries) {
  const byTarget = new Map();
  for (const member of entries) {
    if (member.row.eligibility !== 'eligible') continue;
    const {symbol,venue,quoteCurrency} = member.asset;
    const key = JSON.stringify([symbol,venue,quoteCurrency,Date.parse(member.row.endAt)]);
    if (!byTarget.has(key)) byTarget.set(key,[]);
    byTarget.get(key).push(member);
  }
  const targets = [];
  let count = 0, low = 0, high = 0, consistent = true;
  for (const members of byTarget.values()) {
    const result = evaluateTarget(members);
    targets.push(result.detail);
    count += members.length;
    if (result.detail.status === 'inconsistent_evidence') consistent = false;
    else {low += result.low; high += result.high;}
  }
  const status = !count ? 'no_eligible_cases' : consistent ? 'ok' : 'inconsistent_evidence';
  return {status,targetCount:targets.length,targets,
    lowerMeanBrier:count && consistent ? low/(count*SCALE) : null,
    upperMeanBrier:count && consistent ? high/(count*SCALE) : null,
    comparison:consistent ? compareUniform(low,high,count) : 'inconsistent_evidence'};
}
