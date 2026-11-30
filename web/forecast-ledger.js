// Local research custody. The hash chain detects damaged handoffs; a holder can rewrite it.
import { parsePacket, finitePrice, record } from './packet-parse.js';
import { timestamp, safeSourceUrl } from './packet-validate.js';
import { verifyReceipt } from './packet-receipts.js';
import { scoreProbabilities } from './packet-outcomes.js';

const FORMAT = 'crypto-research-register.v2';
export const MAX_LEDGER_BYTES = 4 * 1024 * 1024;
const encoder = new TextEncoder();
const fields = {
  register: ['packet', 'receipt'], observe: ['horizon', 'capture'],
  adjudicate: ['horizon', 'observationId', 'reason'], withdraw: ['horizon', 'observationId', 'reason'],
  review: ['reviewer', 'lesson', 'followUp'],
  assign: ['reviewSeq', 'actor', 'owner', 'dueAt', 'note'],
  close: ['reviewSeq', 'actor', 'note', 'horizon', 'observationId'],
  reopen: ['reviewSeq', 'actor', 'note'],
};
const guard = (ok, message) => { if (!ok) throw new Error(message); };
const exact = (object, keys) => record(object) && Object.keys(object).length === keys.length && keys.every(k => Object.hasOwn(object,k));
const bounded = (text, limit) => typeof text === 'string' && text.trim().length > 0 && text.length <= limit;
const digestBytes = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  byte => byte.toString(16).padStart(2,'0')).join('');
const digest = text => digestBytes(encoder.encode(text));
export const emptyLedger = () => ({format:FORMAT,head:null,events:[]});

function checkEnvelope(ledger) {
  guard(exact(ledger,['format','head','events']) && ledger.format === FORMAT && Array.isArray(ledger.events)
    && ledger.events.length <= 512, 'Unsupported or oversized register.');
  guard(encoder.encode(JSON.stringify(ledger)).length <= MAX_LEDGER_BYTES,'Register exceeds 4 MiB.');
  guard(ledger.head === (ledger.events.at(-1)?.hash ?? null),'Register head mismatch.');
}

function horizonResult(forecast, h, cutoff) {
  const observations = [...h.observations.values()].map(o => ({...o,selected:o.id === h.choice}));
  const base = {horizon:h.spec.id, endAt:h.spec.endAt, observations};
  const end = timestamp(h.spec.endAt);
  if (forecast.registered >= end || timestamp(forecast.receipt.checkedAt) >= end) return {...base,state:'late_registration'};
  if (cutoff < end) return {...base,state:'not_matured'};
  const available = observations.filter(o => !o.withdrawn);
  if (!available.length) return {...base,state:'observation_unavailable'};
  const selected = available.find(o => o.selected) ?? available[0];
  if (!h.choice && available.some(o => o.price !== selected.price)) return {...base,state:'disputed'};
  const {scenarios} = h.spec;
  const index = scenarios.findIndex(s => selected.price >= s.lower && (s.upper === null || selected.price < s.upper));
  guard(index >= 0,'Observation is outside the registered scenario ranges.');
  return {...base,state:'scored',outcome:scenarios[index].label,observedPrice:selected.price,
    captureSha256:selected.id,sourceUrl:selected.sourceUrl,...scoreProbabilities(scenarios.map(s=>s.probability/100),index)};
}

function horizonResults(forecast, at) {
  return [...forecast.horizons.values()].map(h => horizonResult(forecast,h,at));
}

// Review sequence numbers are already stable in v2.0 backups. Project tasks on replay
// so importing an older register never appends events or changes its checksum.
const newTask = () => ({state:'open', owner:null, dueAt:null, log:[]});

function changeTask(forecast, command, at, seq) {
  const {reviewSeq, actor, note, type} = command;
  const review = forecast.reviews.find(r => r.reviewSeq === reviewSeq);
  guard(review && Number.isSafeInteger(reviewSeq), 'Choose a retrospective belonging to this forecast.');
  guard(bounded(actor,100) && bounded(note,2000), 'Supply an actor alias and a note for this action.');
  const task = review.task;
  const action = {seq, at:new Date(at).toISOString(), type, actor, note, reviewSeq};
  if (type === 'reopen') {
    guard(task.state === 'closed', 'Only a closed follow-up can be reopened.');
    task.state = task.owner ? 'assigned' : 'open';
  } else {
    guard(task.state !== 'closed', 'Reopen the closed follow-up before changing it.');
    if (type === 'assign') {
      const due = timestamp(command.dueAt);
      guard(bounded(command.owner,100) && due !== null && due > at,
        'Supply an owner and a future due timestamp with an explicit offset.');
      Object.assign(task,{state:'assigned',owner:command.owner,dueAt:new Date(due).toISOString()});
      Object.assign(action,{owner:task.owner,dueAt:task.dueAt});
    } else {
      const {horizon,observationId} = command;
      if (horizon !== null || observationId !== null) {
        const evidence = forecast.horizons.get(horizon)?.observations.get(observationId);
        guard(evidence && !evidence.withdrawn, 'Closing evidence must be active in the selected forecast and horizon.');
      }
      task.state = 'closed';
      Object.assign(action,{horizon,observationId});
    }
  }
  task.log.push(action);
  return action;
}

function taskAtCutoff(review, forecast, cutoff) {
  const task = review.task;
  const close = task.state === 'closed' ? task.log.at(-1) : null;
  return {...task, overdue:task.state !== 'closed' && task.dueAt !== null && timestamp(task.dueAt) <= cutoff,
    needsReview:Boolean(close?.observationId && forecast.horizons.get(close.horizon).observations.get(close.observationId).withdrawn)};
}

async function apply(forecasts, command, at, seq) {
  const {type,id} = command ?? {};
  const optional = type === 'observe' && Object.hasOwn(command,'artifact') ? ['artifact'] : [];
  guard(Object.hasOwn(fields,type) && exact(command,['type','id',...fields[type],...optional]),'Unsupported operation or unexpected fields.');
  guard(typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(id),'Use a forecast ID of 1–64 letters, numbers, dots, underscores or hyphens.');
  let forecast = forecasts.get(id);
  const date = new Date(at).toISOString();
  const history = {seq,type,at:date};
  if (type === 'register') {
    guard(!forecast,'Forecast ID is already registered.');
    const {packet,receipt} = command;
    const result = await verifyReceipt(JSON.stringify(receipt),packet,at);
    guard(result.recordMatches && result.digestMatches && receipt.chartEligible && timestamp(receipt.checkedAt) <= at,
      'Registration requires a matching chart-eligible receipt recorded by registration time.');
    guard(![...forecasts.values()].some(f=>f.receipt.packetSha256 === receipt.packetSha256),'Packet is already registered.');
    forecast = {id,packet,receipt,registered:at,history:[],reviews:[],horizons:new Map(packet.horizons.map(spec=>
      [spec.id,{spec,observations:new Map(),choice:null}]))};
    forecasts.set(id,forecast);
    history.packetSha256 = receipt.packetSha256;
  } else {
    guard(forecast,'Forecast ID is unknown.');
    if (type === 'review') {
      guard(bounded(command.reviewer,100) && bounded(command.lesson,2000) && bounded(command.followUp,2000),
        'Supply a reviewer alias, lesson and follow-up within the limits.');
      const snapshot = horizonResults(forecast,at);
      guard(snapshot.some(h => timestamp(h.endAt) <= at),'A retrospective needs at least one matured horizon.');
      forecast.reviews.push({reviewSeq:seq,task:newTask(),at:date,reviewer:command.reviewer,lesson:command.lesson,followUp:command.followUp,
        snapshot,snapshotSha256:await digest(JSON.stringify(snapshot))});
    } else if (['assign','close','reopen'].includes(type)) {
      Object.assign(history,changeTask(forecast,command,at,seq));
    } else {
      const h = forecast.horizons.get(command.horizon);
      guard(h,'Unknown horizon.');
      history.horizon = command.horizon;
      if (type === 'observe') {
        guard(typeof command.capture === 'string' && encoder.encode(command.capture).length <= 16384,'Capture exceeds 16 KiB.');
        const row = parsePacket(command.capture);
        guard(exact(row,['symbol','quoteCurrency','venue','observedAt','capturedAt','price','sourceUrl']), 'Supply exactly the seven capture fields.');
        const asset = forecast.packet.asset, end = timestamp(h.spec.endAt), captured = timestamp(row.capturedAt);
        guard(['symbol','quoteCurrency','venue'].every(k => row[k] === asset[k]),'Capture identity differs from registered packet.');
        guard(timestamp(row.observedAt) === end && captured !== null && captured >= end && captured <= at,
          'Use the exact horizon end and a capture time between the end and the local record time.');
        guard(finitePrice(row.price) && typeof row.sourceUrl === 'string' && safeSourceUrl(row.sourceUrl) !== null,
          'Supply a valid price and source URL.');
        const observationId = await digest(command.capture);
        guard(!h.observations.has(observationId),'These capture bytes are already recorded.');
        const artifactMetadata = {};
        if (Object.hasOwn(command,'artifact')) {
          guard(typeof command.artifact === 'string' && command.artifact.length <= 87384,'Artifact exceeds 64 KiB.');
          const binary = atob(command.artifact);
          guard(binary.length > 0 && binary.length <= 65536 && btoa(binary) === command.artifact,'Invalid artifact encoding or size.');
          const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
          artifactMetadata.sourceArtifactSha256 = await digestBytes(bytes);
          artifactMetadata.sourceArtifactBytes = bytes.length;
        }
        h.observations.set(observationId,{...artifactMetadata,id:observationId,price:row.price,sourceUrl:row.sourceUrl,capturedAt:row.capturedAt,
          observedAt:row.observedAt,recordedAt:date,withdrawn:false});
        h.choice = null; // Newly introduced evidence reopens adjudication.
        history.observationId = observationId;
      } else {
        const o = h.observations.get(command.observationId);
        guard(o && !o.withdrawn && bounded(command.reason,2000),'Choose active evidence and supply a reason.');
        if (type === 'withdraw') {
          o.withdrawn = true;
          h.choice = null;
        } else {
          const prices = new Set([...h.observations.values()].filter(item=>!item.withdrawn).map(item=>item.price));
          guard(prices.size > 1 && h.choice !== o.id,'Adjudication needs competing prices and a new choice.');
          h.choice = o.id;
        }
        Object.assign(history,{observationId:o.id,reason:command.reason});
      }
    }
  }
  forecast.history.push(history);
}

async function walk(ledger, now, cutoff=now) {
  checkEnvelope(ledger);
  const forecasts = new Map(), visible = new Map();
  let previous = null, lastAt = -Infinity;
  const filtered = ledger.events.some(e => timestamp(e?.at) > cutoff);
  for (const [index,event] of ledger.events.entries()) {
    guard(exact(event,['seq','at','previous','command','hash']) && event.seq === index+1 && event.previous === previous,
      'Event sequence or predecessor mismatch.');
    const at = timestamp(event.at);
    guard(at !== null && new Date(at).toISOString() === event.at && at >= lastAt && at <= now,'Invalid register chronology.');
    const hash = await digest(JSON.stringify([event.seq,event.at,previous,event.command]));
    guard(hash === event.hash,'Event checksum mismatch.');
    await apply(forecasts,event.command,at,event.seq);
    if (filtered && at <= cutoff) await apply(visible,event.command,at,event.seq);
    previous = hash;
    lastAt = at;
  }
  return filtered ? visible : forecasts;
}
export async function verifyLedger(ledger, now=Date.now()) { await walk(ledger,now); return true; }

export async function appendEvent(ledger, command, now=Date.now()) {
  const forecasts = await walk(ledger,now);
  const seq = ledger.events.length + 1;
  guard(seq <= 512,'Register has reached the 512-event limit.');
  const at = new Date(now).toISOString();
  const previous = ledger.head;
  const clean = structuredClone(command);
  await apply(forecasts,clean,now,seq);
  const hash = await digest(JSON.stringify([seq,at,previous,clean]));
  const next = {format:FORMAT,head:hash,events:[...ledger.events,{seq,at,previous,command:clean,hash}]};
  checkEnvelope(next);
  return next;
}

export async function report(ledger, asOf=new Date().toISOString(), now=Date.now()) {
  const cutoff = timestamp(asOf);
  guard(cutoff !== null && cutoff <= now,'Use a past or current as-of timestamp with explicit offset.');
  const forecasts = [], followUps = [], groups = new Map();
  for (const f of (await walk(ledger,now,cutoff)).values()) {
    const horizons = horizonResults(f,cutoff);
    const current = await digest(JSON.stringify(horizons));
    const reviews = f.reviews.map(r => ({...r,task:taskAtCutoff(r,f,cutoff),stale:r.snapshotSha256 !== current}));
    for (const r of reviews) {
      followUps.push({id:f.id, reviewSeq:r.reviewSeq, followUp:r.followUp, reviewer:r.reviewer, ...r.task});
    }
    forecasts.push({id:f.id,symbol:f.packet.asset.symbol,quoteCurrency:f.packet.asset.quoteCurrency,venue:f.packet.asset.venue,kind:f.packet.kind,registeredAt:new Date(f.registered).toISOString(),
      packetSha256:f.receipt.packetSha256,horizons,history:f.history,reviews});
    for (const h of horizons) {
      const key = JSON.stringify([f.packet.kind,h.horizon]);
      if (!groups.has(key)) groups.set(key,{kind:f.packet.kind,horizon:h.horizon,total:0,scored:0,states:{},sumBrier:0});
      const g = groups.get(key);
      g.total++;
      g.states[h.state] = (g.states[h.state] ?? 0) + 1;
      if (h.state === 'scored') { g.scored++; g.sumBrier += h.brier; }
    }
  }
  const cohorts = [...groups.values()].map(({sumBrier,...g})=>({...g,meanBrier:g.scored ? sumBrier/g.scored : null}));
  const priority = task => task.needsReview ? 0 : task.overdue ? 1 : task.state === 'closed' ? 3 : 2;
  followUps.sort((a,b) => priority(a)-priority(b)
    || (timestamp(a.dueAt) ?? Number.MAX_SAFE_INTEGER)-(timestamp(b.dueAt) ?? Number.MAX_SAFE_INTEGER) || a.reviewSeq-b.reviewSeq);
  return {format:'crypto-research-audit.v2',researchOnly:true,asOf,forecasts,cohorts,followUps,
    limitation:'Times and authors are local declarations. Hashes detect damage, without authenticating custody or source content. Summaries describe scored horizons and show all missing cases.'};
}
