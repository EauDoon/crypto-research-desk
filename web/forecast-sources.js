import { report } from './forecast-ledger.js';
import { finitePrice, parsePacket, record } from './packet-parse.js';
import { timestamp } from './packet-validate.js';

const tapeFormat = 'crypto-research-quote-tape.v1';
const identityFields = ['symbol','venue','quoteCurrency'];
const rowFields = [...identityFields,'observedAt','price'];
const hasFields = (value,fields) => record(value) && Object.keys(value).length === fields.length &&
  fields.every(key=>Object.hasOwn(value,key));

function readback(artifact,forecast,endAt,worksheetPrice) {
  if (!artifact) return {status:'missing_artifact',matches:[]};
  const bytes = Uint8Array.from(atob(artifact),c=>c.charCodeAt(0));
  let text;
  try { text = new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
  catch { return {status:'unsupported_artifact',matches:[]}; }
  if (!text.trimStart().startsWith('{')) return {status:'unsupported_artifact',matches:[]};
  let tape;
  try { tape = parsePacket(text); }
  catch { return {status:'invalid_tape',matches:[]}; }
  if (tape.format !== tapeFormat) return {status:'unsupported_artifact',matches:[]};
  if (!hasFields(tape,['format','observations']) || !Array.isArray(tape.observations)) return {status:'invalid_tape',matches:[]};
  const matches = [];
  const target = timestamp(endAt);
  for (const [i,row] of tape.observations.entries()) {
    if (!hasFields(row,rowFields) || !identityFields.every(key=>typeof row[key] === 'string' &&
      row[key].trim().length > 0 && row[key].length <= 120) || timestamp(row.observedAt) === null || !finitePrice(row.price)) {
      return {status:'invalid_tape',matches:[]};
    }
    if (identityFields.every(key=>row[key] === forecast[key]) && timestamp(row.observedAt) === target) {
      matches.push({row:i+1,price:row.price});
    }
  }
  if (!matches.length) return {status:'no_target',matches};
  if (matches.some(m=>m.price !== matches[0].price)) return {status:'conflicting_rows',matches};
  return {status:matches[0].price === worksheetPrice ? 'matched' : 'mismatch',matches};
}

export async function sourceAudit(ledger,asOf=new Date().toISOString(),now=Date.now()) {
  const audit = await report(ledger,asOf,now);
  const cutoff = timestamp(audit.asOf);
  const events = ledger.events.filter(e=>timestamp(e.at) <= cutoff);
  const rows = [];
  for (const forecast of audit.forecasts) {
    // Evidence identifiers are scoped to a case and horizon. Two cases can retain
    // identical worksheets with different source bytes, even at the same instant.
    const observations = new Map(forecast.history.filter(e=>e.type === 'observe')
      .map(e=>[e.horizon + '/' + e.observationId,events[e.seq-1]]));
    for (const h of forecast.horizons) {
      for (const obs of h.observations) {
        const event = observations.get(h.horizon + '/' + obs.id);
        rows.push({id:forecast.id,horizon:h.horizon,endAt:h.endAt,symbol:forecast.symbol,venue:forecast.venue,
          quoteCurrency:forecast.quoteCurrency,observationId:obs.id,sourceArtifactSha256:obs.sourceArtifactSha256 ?? null,
          sourceUrl:obs.sourceUrl,recordedAt:obs.recordedAt,sequence:event.seq,worksheetPrice:obs.price,
          withdrawn:obs.withdrawn,scoredSource:h.state === 'scored' && h.captureSha256 === obs.id,
          ...readback(event.command.artifact,forecast,h.endAt,obs.price)});
      }
    }
  }
  rows.sort((a,b)=>a.sequence-b.sequence);
  const scored = rows.filter(r=>r.scoredSource);
  const matched = scored.filter(r=>r.status === 'matched').length;
  return {format:'crypto-research-source-audit.v1',asOf:new Date(cutoff).toISOString(),head:events.at(-1)?.hash ?? null,
    eventCount:events.length,summary:{observations:rows.length,scoredSources:scored.length,matchedScoredSources:matched,
      scoredSourcesNeedingReview:scored.length-matched},rows,
    limitation:'Readback compares worksheet prices to supplied local quote-tape bytes. A matching row does not authenticate the source, timestamp, price definition or market price. Scoring and evidence decisions remain in the register.'};
}
