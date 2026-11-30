// Retrospective research only. No connections, real-time quotes, orders or portfolio sizing.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HORIZONS, MAX_JSON_INPUT_BYTES } from '../web/packet-constants.js';
import { finitePrice, record } from '../web/packet-parse.js';
import { safeSourceUrl, timestamp } from '../web/packet-validate.js';
import { verifyReceipt } from '../web/packet-receipts.js';
import { readJsonFile, assertSupportedNode } from './runtime.mjs';

function requireValue(ok, message) { if (!ok) throw new Error(message); }
const researchLimit = 'Scores describe supplied observations only. A local receipt and capture digest are not authenticated timestamps or proof of source contents. Overlapping horizons are not independent samples. No trade, P&L, general calibration or skill is established.';
export function template(packet, receipt) {
  return { format:'crypto-research-outcomes.v1', packetSha256:receipt.packetSha256, kind:packet.kind,
    symbol:packet.asset.symbol, quoteCurrency:packet.asset.quoteCurrency, venue:packet.asset.venue,
    observations:packet.horizons.map(h=>({ horizon:h.id, observedAt:h.endAt, capturedAt:null,
      price:null, sourceUrl:null, captureSha256:null })) };
}
export function scoreProbabilities(probabilities, outcome) {
  // Multiclass (unscaled) Brier: [0,2]. Normalized ranked probability score: [0,1].
  let brier=0, ordered=0, cumulative=0;
  for(let i=0;i<probabilities.length;i++) {
    brier+=(probabilities[i]-Number(i===outcome))**2; cumulative+=probabilities[i];
    if(i<probabilities.length-1) ordered+=(cumulative-Number(outcome<=i))**2;
  }
  const p=probabilities[outcome], uniformBrier=2/3;
  return { brier, uniformBrier, brierImprovementVsUniform:uniformBrier-brier,
    rankedProbabilityScore:ordered/2, outcomeProbability:p,
    logLossNats:p===0?null:-Math.log(p), infiniteLogLoss:p===0 };
}
export async function score(packet, receipt, input, asOf) {
  const cutoff=timestamp(asOf);
  requireValue(cutoff!==null,'Use an as-of timestamp with explicit offset.');
  const verification=await verifyReceipt(JSON.stringify(receipt),packet,cutoff);
  requireValue(verification.digestMatches && verification.recordMatches && receipt.chartEligible,'A matching, originally chart-eligible packet receipt is required.');
  requireValue(timestamp(receipt.checkedAt)<=cutoff,'The receipt is newer than the evaluation cutoff.');
  const layout=template(packet,receipt);
  for(const key of ['format','packetSha256','kind','symbol','quoteCurrency','venue']) requireValue(input?.[key]===layout[key],'Observation identity mismatch: '+key);
  requireValue(Array.isArray(input.observations) && input.observations.length<=4,'At most four horizon observations are allowed.');
  const mapped=new Map(), validIds=new Set(HORIZONS.map(h=>h.id));
  for(const row of input.observations) {
    requireValue(record(row)&&validIds.has(row.horizon)&&!mapped.has(row.horizon),'Unknown or repeated horizon.');
    const end=packet.horizons.find(h=>h.id===row.horizon).endAt;
    requireValue(timestamp(row.observedAt)!==null && timestamp(row.observedAt)===timestamp(end),'Observation must be exactly at its horizon boundary.');
    const fields=['capturedAt','price','sourceUrl','captureSha256'];
    if(fields.every(k=>row[k]===null)) {mapped.set(row.horizon,null);continue;}
    const captured=timestamp(row.capturedAt);
    requireValue(captured!==null && captured>=timestamp(end),'Capture cannot predate the observation.');
    requireValue(finitePrice(row.price) && typeof row.sourceUrl==='string' && safeSourceUrl(row.sourceUrl)!==null &&
      typeof row.captureSha256==='string' && /^[0-9a-f]{64}$/.test(row.captureSha256),'Price, source URL and capture SHA-256 are required together.');
    mapped.set(row.horizon,row);
  }
  const horizons=packet.horizons.map(h=>{
    const row=mapped.get(h.id), end=timestamp(h.endAt), base={horizon:h.id,endAt:h.endAt};
    if(timestamp(receipt.checkedAt)>=end) return {...base,state:'no_pre_outcome_receipt'};
    if(end>cutoff) return {...base,state:'not_matured'};
    if(!row||timestamp(row.capturedAt)>cutoff) return {...base,state:'observation_unavailable'};
    const index=h.scenarios.findIndex(s=>row.price>=s.lower && (s.upper===null || row.price<s.upper));
    requireValue(index!==-1,'No matching forecast range.');
    const probabilities=h.scenarios.map(s=>s.probability/100);
    return {...base,state:'scored',outcome:h.scenarios[index].label,observedPrice:row.price,
      capturedAt:row.capturedAt,sourceUrl:row.sourceUrl,captureSha256:row.captureSha256,
      ...scoreProbabilities(probabilities,index)};
  });
  return {format:'crypto-research-scorecard.v1',researchOnly:true,kind:packet.kind,asOf,
    symbol:layout.symbol,quoteCurrency:layout.quoteCurrency,venue:layout.venue,packetSha256:receipt.packetSha256,
    receiptCheckedAt:receipt.checkedAt,eligibleAtFreeze:receipt.chartEligible,
    scoredHorizons:horizons.filter(r=>r.state==='scored').length,totalHorizons:horizons.length,
    horizons,limitation:researchLimit};
}
const usage='node tools/score-outcomes.mjs PACKET.json RECEIPT.json --template | PACKET.json RECEIPT.json OUTCOMES.json [--as-of TIMESTAMP]';
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try {
    assertSupportedNode();
    const a=process.argv.slice(2);
    if(a.length===1 && ['-h','--help'].includes(a[0])) console.log(usage);
    else {
      requireValue((a.length===3 || (a.length===5 && a[3]==='--as-of' && a[2]!=='--template')) && a.slice(0,2).every(k=>!k.startsWith('-')),usage);
      const packet=await readJsonFile(a[0],MAX_JSON_INPUT_BYTES),receipt=await readJsonFile(a[1],65536);
      const now=new Date(), at=a[4]??now.toISOString();
      requireValue(timestamp(at)!==null && timestamp(at)<=now.getTime(),'Invalid or future evaluation cutoff.');
      if(a[2]==='--template'){
        const v=await verifyReceipt(JSON.stringify(receipt),packet,now.getTime());
        requireValue(v.digestMatches&&v.recordMatches&&receipt.chartEligible,'Use a matching chart-eligible receipt.');
        console.log(JSON.stringify(template(packet,receipt),null,2));
      } else console.log(JSON.stringify(await score(packet,receipt,await readJsonFile(a[2],65536),at),null,2));
    }
  } catch(e) { console.error('Cannot score outcomes: '+e.message);process.exitCode=2; }
}
