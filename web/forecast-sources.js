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

function sourceRows(audit,events) {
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
  return rows;
}

export async function sourceAudit(ledger,asOf=new Date().toISOString(),now=Date.now()) {
  const audit = await report(ledger,asOf,now);
  const cutoff = timestamp(audit.asOf);
  const events = ledger.events.filter(e=>timestamp(e.at) <= cutoff);
  const rows = sourceRows(audit,events);
  const scored = rows.filter(r=>r.scoredSource);
  const matched = scored.filter(r=>r.status === 'matched').length;
  return {format:'crypto-research-source-audit.v1',asOf:new Date(cutoff).toISOString(),head:events.at(-1)?.hash ?? null,
    eventCount:events.length,summary:{observations:rows.length,scoredSources:scored.length,matchedScoredSources:matched,
      scoredSourcesNeedingReview:scored.length-matched},rows,
    limitation:'Readback compares worksheet prices to supplied local quote-tape bytes. A matching row does not authenticate the source, timestamp, price definition or market price. Scoring and evidence decisions remain in the register.'};
}

// Share the chosen worksheet's artifact comparison with the source audit.
export async function resolutionReport(ledger,id,horizon,asOf=new Date().toISOString(),now=Date.now()) {
  const audit = await report(ledger,asOf,now);
  const cutoff = timestamp(asOf);
  const f = audit.forecasts.find(item => item.id === id);
  const h = f?.horizons.find(item => item.horizon === horizon);
  if (!h) throw new Error('Forecast or horizon is unknown at this cutoff.');
  const events = ledger.events.filter(e => timestamp(e.at) <= cutoff);
  let selectedSourceReadback = null;
  if (h.state === 'scored') {
    const row = h.observations.find(o => o.id === h.captureSha256);
    const receipt = f.history.find(e => e.type === 'observe' && e.horizon === horizon && e.observationId === row.id);
    const comparison = readback(events[receipt.seq-1].command.artifact,f,h.endAt,row.price);
    selectedSourceReadback = {...comparison,sourceArtifactSha256:row.sourceArtifactSha256 ?? null,needsReview:comparison.status !== 'matched'};
  }
  return {format:'crypto-research-resolution.v1',asOf:new Date(cutoff).toISOString(),head:events.at(-1)?.hash ?? null,
    eventCount:events.length,id,horizon,endAt:h.endAt,state:h.state,observedPrice:h.observedPrice ?? null,
    brier:h.brier ?? null,captureSha256:h.captureSha256 ?? null,resolution:h.resolution ?? null,
    planHash:h.resolution ? events[h.resolution.planSeq-1].hash : null,selectedSourceReadback,
    limitation:'Source priority uses the exact URL claimed in a worksheet and local custody time. Source readback compares retained bytes. Neither step authenticates the market price, price definition, source or timing.'};
}

export async function closureEvidence(ledger,asOf=new Date().toISOString(),now=Date.now()) {
  const audit = await report(ledger,asOf,now);
  const cutoff = timestamp(audit.asOf);
  const events = ledger.events.filter(e => timestamp(e.at) <= cutoff);
  const key = (id,horizon,observationId) => JSON.stringify([id,horizon,observationId]);
  const sources = new Map(sourceRows(audit,events).map(e => [key(e.id,e.horizon,e.observationId),e]));
  const rows = [];
  const closed = audit.followUps.filter(t => t.state === 'closed');
  for (const task of closed) {
    const close = task.log.at(-1);
    if (close.observationId === null) continue;
    const evidence = sources.get(key(task.id,close.horizon,close.observationId));
    rows.push({id:task.id,reviewSeq:task.reviewSeq,followUp:task.followUp,owner:task.owner,
      closeSeq:close.seq,closeHash:events[close.seq-1].hash,closedAt:close.at,actor:close.actor,note:close.note,
      needsReview:evidence.withdrawn || evidence.status !== 'matched',evidence});
  }
  rows.sort((a,b) => Number(b.needsReview)-Number(a.needsReview) || a.closeSeq-b.closeSeq);
  return {format:'crypto-research-closure-evidence.v1',asOf:new Date(cutoff).toISOString(),head:events.at(-1)?.hash ?? null,
    eventCount:events.length,summary:{closed:closed.length,evidenceLinked:rows.length,procedureOnly:closed.length-rows.length,
      needsReview:rows.filter(r => r.needsReview).length},rows,
    limitation:'Each row checks the worksheet and file linked by its current closure at this cutoff. A later score may use another receipt. A matching local tape establishes consistency between supplied records. Reopening requires a separate operator decision.'};
}
