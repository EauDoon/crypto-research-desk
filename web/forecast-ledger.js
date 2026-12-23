// Local research custody. The hash chain detects damaged handoffs; a holder can rewrite it.
import { parsePacket, finitePrice, record } from './packet-parse.js';
import { timestamp, safeSourceUrl } from './packet-validate.js';
import { verifyReceipt } from './packet-receipts.js';
import { scoreProbabilities } from './packet-outcomes.js';

const FORMAT = 'crypto-research-register.v2';
export const MAX_LEDGER_BYTES = 4 * 1024 * 1024;
const encoder = new TextEncoder();
const fields = {
  'plan-resolution': ['horizon','definition','primaryUrl','reserveUrl','deadline'],
  'seal-trial': ['question','horizon','pairs'],
  'seal-study': ['question','horizon','members'],
  register: ['packet', 'receipt'], supersede: ['predecessorId','packet','receipt','reason'], observe: ['horizon', 'capture'],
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

function projectResolution(h, cutoff) {
  const plan = h.plan;
  const deadline = timestamp(plan.deadline);
  const candidates = [];
  for (const o of h.observations.values()) {
    const tier = o.sourceUrl === plan.primaryUrl ? 'primary' : o.sourceUrl === plan.reserveUrl ? 'reserve' : null;
    let disposition = 'eligible';
    if (o.withdrawn) disposition = 'withdrawn';
    else if (tier === null) disposition = 'unlisted';
    else if (timestamp(o.recordedAt) >= deadline) disposition = 'late';
    candidates.push({id:o.id,sourceUrl:o.sourceUrl,price:o.price,recordedAt:o.recordedAt,tier,disposition});
  }
  const base = {...plan,tier:null,selectedId:null,candidates};
  if (cutoff < timestamp(h.spec.endAt)) return {...base,status:'before_target'};
  if (cutoff < deadline) return {...base,status:'collecting'};
  for (const tier of ['primary','reserve']) {
    const eligible = candidates.filter(c => c.tier === tier && c.disposition === 'eligible');
    if (eligible.length === 0) continue;
    const first = eligible[0];
    if (eligible.some(c => c.price !== first.price)) return {...base,tier,status:'conflicting'};
    return {...base,tier,status:'resolved',selectedId:first.id};
  }
  return {...base,status:'no_eligible_source'};
}

function horizonResult(forecast, h, cutoff) {
  const resolution = h.plan ? projectResolution(h,cutoff) : null;
  const choice = resolution ? resolution.selectedId : h.choice;
  const observations = [...h.observations.values()].map(o => ({...o,selected:o.id === choice}));
  const base = {horizon:h.spec.id, endAt:h.spec.endAt, observations};
  if (resolution) base.resolution = resolution;
  const end = timestamp(h.spec.endAt);
  if (forecast.registered >= end || timestamp(forecast.receipt.checkedAt) >= end) return {...base,state:'late_registration'};
  if (cutoff < end) return {...base,state:'not_matured'};
  if (resolution?.status === 'collecting') return {...base,state:'resolution_pending'};
  if (resolution?.status === 'conflicting') return {...base,state:'disputed'};
  const available = observations.filter(o => !o.withdrawn);
  if (!available.length || resolution?.status === 'no_eligible_source') return {...base,state:'observation_unavailable'};
  const selected = available.find(o => o.selected) ?? available[0];
  if (!choice && available.some(o => o.price !== selected.price)) return {...base,state:'disputed'};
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

// Editing permits a small clock-skew allowance. Prospective research custody
// compares the actual known input dates against the receipt's exact instant.
export function inputsByReceipt(packet, receipt) {
  const checkedAt = timestamp(receipt.checkedAt);
  const dated = [packet.reference.capturedAt, packet.riskReview.reviewedAt,
    ...packet.sources.flatMap(source => [source.publishedAt,source.capturedAt])];
  return dated.every(value => value === null || (timestamp(value) !== null && timestamp(value) <= checkedAt));
}

function revisionParent(forecasts, command, at) {
  const parent = forecasts.get(command.predecessorId);
  guard(parent && !parent.successorId, 'Choose an existing chain tip as predecessor.');
  const {packet,receipt} = command;
  guard(bounded(command.reason,2000), 'Supply the reason for superseding the forecast.');
  guard(parent.packet.kind === packet.kind && ['symbol','venue','quoteCurrency'].every(k =>
    packet.asset[k] === parent.packet.asset[k]), 'Revision identity must match the predecessor instrument, venue, quote currency and kind.');
  guard(at > parent.registered && timestamp(receipt.checkedAt) >= parent.registered
    && timestamp(packet.reference.capturedAt) >= timestamp(parent.packet.reference.capturedAt),
    'Revision custody must follow the predecessor, with a fresh receipt and a non-regressing reference cutoff.');
  guard(inputsByReceipt(packet, receipt), 'Forecast inputs and review must be dated by the receipt.');
  guard(packet.horizons.some(h => timestamp(h.endAt) > at), 'At least one successor horizon must still be open.');
  return parent;
}

function compareHorizons(parent, child, cutoff) {
  const parentHorizons = [...parent.horizons.values()];
  const certified = inputsByReceipt(parent.packet,parent.receipt) && inputsByReceipt(child.packet,child.receipt);
  return [...child.horizons.values()].map(next => {
    const sameTarget = parentHorizons.find(h => timestamp(h.spec.endAt) === timestamp(next.spec.endAt));
    // A same-label horizon is provided only to explain why the two endpoints differ.
    const prior = sameTarget ?? parent.horizons.get(next.spec.id);
    const before = horizonResult(parent,prior,cutoff), after = horizonResult(child,next,cutoff);
    const row = {predecessorHorizon:prior.spec.id,successorHorizon:next.spec.id,
      predecessorEndAt:prior.spec.endAt,successorEndAt:next.spec.endAt,
      predecessorState:before.state,successorState:after.state,probabilityDeltaPoints:null,brierDelta:null};
    if (!sameTarget) return {...row,state:'target_mismatch'};
    if (!certified) return {...row,state:'input_time_mismatch'};
    if (before.state === 'late_registration' || after.state === 'late_registration') return {...row,state:'late_registration'};
    const oldScenarios = prior.spec.scenarios, newScenarios = next.spec.scenarios;
    if (!newScenarios.every((s,i) => s.label === oldScenarios[i].label && s.lower === oldScenarios[i].lower
      && s.upper === oldScenarios[i].upper)) return {...row,state:'range_mismatch'};
    row.probabilityDeltaPoints = newScenarios.map((s,i) => (Math.round(s.probability*100)-Math.round(oldScenarios[i].probability*100))/100);
    if (before.state !== 'scored' || after.state !== 'scored') return {...row,state:'awaiting_scores'};
    if (before.observedPrice !== after.observedPrice) return {...row,state:'outcome_mismatch'};
    return {...row,state:'comparable',brierDelta:after.brier-before.brier};
  });
}

function sealStudy(forecasts,studies,command,at,seq) {
  const {id,question,horizon,members} = command;
  guard(!studies.has(id),'Study ID is already sealed.');
  guard(bounded(question,2000),'Supply a study question of up to 2000 characters.');
  guard(Array.isArray(members) && members.length >= 1 && members.length <= 128 &&
    new Set(members).size === members.length,'Choose 1 to 128 distinct original case IDs.');
  let kind;
  for (const member of members) {
    const f = forecasts.get(member);
    guard(f && f.predecessorId === null,'Each study member must be an existing original registration.');
    if (kind === undefined) kind = f.packet.kind;
    guard(f.packet.kind === kind,'Study members must share one packet kind.');
    guard(inputsByReceipt(f.packet,f.receipt),'Study inputs and review must be dated by the receipt.');
    const h = f.horizons.get(horizon);
    guard(h && at < timestamp(h.spec.endAt),'Seal strictly before every selected horizon closes.');
  }
  studies.set(id,{id,question,horizon,kind,members:[...members],sealedAt:new Date(at).toISOString(),sealSeq:seq});
}

function trialTarget(forecast,horizon,at) {
  guard(forecast && forecast.predecessorId === null,'Each trial role requires an existing original forecast.');
  guard(inputsByReceipt(forecast.packet,forecast.receipt),'Trial inputs and review must be dated by the receipt.');
  const spec = forecast.horizons.get(horizon)?.spec;
  guard(spec && at < timestamp(spec.endAt),'Seal strictly before every trial target closes.');
  const {symbol,venue,quoteCurrency} = forecast.packet.asset;
  return {target:JSON.stringify([symbol,venue,quoteCurrency,timestamp(spec.endAt)]),kind:forecast.packet.kind,
    ranges:JSON.stringify(spec.scenarios.map(s => [s.label,s.lower,s.upper]))};
}

function sealTrial(forecasts,trials,command,at,seq) {
  const {id,question,horizon,pairs} = command;
  guard(!trials.has(id),'Trial ID is already sealed.');
  guard(bounded(question,2000) && Array.isArray(pairs) && pairs.length >= 1 && pairs.length <= 64,
    'Supply a question of up to 2000 characters and 1 to 64 pairs.');
  const members = new Set(), targets = new Set();
  for (const pair of pairs) {
    guard(exact(pair,['reference','challenger']),'Each pair needs exactly reference and challenger.');
    const {reference,challenger} = pair;
    guard(reference !== challenger && !members.has(reference) && !members.has(challenger),'A case can occupy only one trial role.');
    const a = trialTarget(forecasts.get(reference),horizon,at);
    const b = trialTarget(forecasts.get(challenger),horizon,at);
    guard(a.target === b.target && a.ranges === b.ranges && a.kind === b.kind,
      'Pair the same kind, instrument, venue, currency, target instant and scenario ranges.');
    guard(!targets.has(a.target),'Each closing target can appear only once in a trial.');
    members.add(reference);
    members.add(challenger);
    targets.add(a.target);
  }
  trials.set(id,{id,question,horizon,pairs:structuredClone(pairs),sealedAt:new Date(at).toISOString(),sealSeq:seq});
}

async function apply({forecasts,studies,trials}, command, at, seq) {
  const {type,id} = command ?? {};
  const optional = type === 'observe' && Object.hasOwn(command,'artifact') ? ['artifact'] : [];
  guard(Object.hasOwn(fields,type) && exact(command,['type','id',...fields[type],...optional]),'Unsupported operation or unexpected fields.');
  guard(typeof id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(id),'Use a forecast ID of 1 to 64 letters, numbers, dots, underscores or hyphens.');
  if (type === 'seal-trial') return sealTrial(forecasts,trials,command,at,seq);
  if (type === 'seal-study') return sealStudy(forecasts,studies,command,at,seq);
  let forecast = forecasts.get(id);
  const date = new Date(at).toISOString();
  const history = {seq,type,at:date};
  if (type === 'register' || type === 'supersede') {
    guard(!forecast,'Forecast ID is already registered.');
    const {packet,receipt} = command;
    const result = await verifyReceipt(JSON.stringify(receipt),packet,at);
    guard(result.recordMatches && result.digestMatches && receipt.chartEligible && timestamp(receipt.checkedAt) <= at,
      'Registration requires a matching chart-eligible receipt recorded by registration time.');
    guard(![...forecasts.values()].some(f=>f.receipt.packetSha256 === receipt.packetSha256),'Packet is already registered.');
    const parent = type === 'supersede' ? revisionParent(forecasts,command,at) : null;
    forecast = {id,packet,receipt,registered:at,predecessorId:parent?.id ?? null,successorId:null,
      rootId:parent?.rootId ?? id,reason:parent ? command.reason : null,history:[],reviews:[],horizons:new Map(packet.horizons.map(spec=>
      [spec.id,{spec,observations:new Map(),choice:null}]))};
    if (parent) {
      parent.successorId = id;
      Object.assign(history,{predecessorId:parent.id,reason:command.reason});
    }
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
      if (type === 'plan-resolution') {
        const {definition,primaryUrl,reserveUrl,deadline} = command;
        const end = timestamp(h.spec.endAt), deadlineAt = timestamp(deadline);
        guard(!h.plan, 'This horizon already has a resolution plan.');
        guard(at < end, 'Plan resolution strictly before the horizon closes.');
        guard(inputsByReceipt(forecast.packet,forecast.receipt),'Forecast inputs and review must be dated by the receipt.');
        guard(bounded(definition,2000),'Supply a price definition of up to 2000 characters.');
        guard(safeSourceUrl(primaryUrl) !== null && (reserveUrl === null ||
          (safeSourceUrl(reserveUrl) !== null && reserveUrl !== primaryUrl)), 'Supply a valid primary HTTPS URL and a distinct reserve URL or null.');
        guard(deadlineAt !== null && deadlineAt > end, 'Use a custody deadline strictly after the target with an explicit offset.');
        h.plan = {definition,primaryUrl,reserveUrl,deadline:new Date(deadlineAt).toISOString(),plannedAt:date,planSeq:seq};
        Object.assign(history,h.plan);
      } else if (type === 'observe') {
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
          guard(!h.plan,'Planned horizons select evidence using the recorded resolution plan.');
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
  const state = {forecasts:new Map(),studies:new Map(),trials:new Map()};
  const visible = {forecasts:new Map(),studies:new Map(),trials:new Map()};
  let previous = null, lastAt = -Infinity;
  const filtered = ledger.events.some(e => timestamp(e?.at) > cutoff);
  for (const [index,event] of ledger.events.entries()) {
    guard(exact(event,['seq','at','previous','command','hash']) && event.seq === index+1 && event.previous === previous,
      'Event sequence or predecessor mismatch.');
    const at = timestamp(event.at);
    guard(at !== null && new Date(at).toISOString() === event.at && at >= lastAt && at <= now,'Invalid register chronology.');
    const hash = await digest(JSON.stringify([event.seq,event.at,previous,event.command]));
    guard(hash === event.hash,'Event checksum mismatch.');
    await apply(state,event.command,at,event.seq);
    if (filtered && at <= cutoff) await apply(visible,event.command,at,event.seq);
    previous = hash;
    lastAt = at;
  }
  return filtered ? visible : state;
}
export async function verifyLedger(ledger, now=Date.now()) { await walk(ledger,now); return true; }

function handoffEntry({seq,at,command,hash}) {
  const {type,id} = command;
  let detail;
  if (type === 'plan-resolution') {
    detail = [command.horizon,command.definition,command.primaryUrl,command.reserveUrl,command.deadline].filter(Boolean).join(' · ');
  } else if (type === 'seal-trial') {
    detail = [command.question,command.horizon,...command.pairs.map(p => p.reference+' (reference) / '+p.challenger+' (challenger)')].join(' · ');
  } else if (type === 'seal-study') {
    detail = [command.question,command.horizon,command.members.join(', ')].join(' · ');
  } else if (type === 'observe') {
    const capture = JSON.parse(command.capture);
    detail = [command.horizon,capture.price,capture.quoteCurrency,capture.venue,capture.sourceUrl].join(' · ');
  } else if (type === 'register' || type === 'supersede') {
    const {symbol,venue,quoteCurrency} = command.packet.asset;
    detail = [symbol,quoteCurrency,venue,command.predecessorId,command.reason].filter(Boolean).join(' · ');
  } else if (type === 'review') {
    detail = [command.reviewer,command.lesson,command.followUp].join(' · ');
  } else {
    detail = [command.reviewSeq,command.actor,command.owner,command.dueAt,command.horizon,
      command.observationId,command.reason,command.note].filter(Boolean).join(' · ');
  }
  return {seq,at,type,id,detail,hash};
}

// Both complete histories must replay, including any tail we will decline to apply.
export async function compareHandoff(local, incoming, now=Date.now()) {
  await Promise.all([verifyLedger(local,now),verifyLedger(incoming,now)]);
  const localEvents = local.events.length, incomingEvents = incoming.events.length;
  let commonEvents = 0;
  while (commonEvents < Math.min(localEvents,incomingEvents) &&
    local.events[commonEvents].hash === incoming.events[commonEvents].hash) commonEvents++;
  let relation = 'diverged';
  if (commonEvents === localEvents) relation = commonEvents === incomingEvents ? 'identical' : 'extension';
  else if (commonEvents === incomingEvents) relation = 'incoming_behind';

  const tail = events => events.slice(commonEvents).map(handoffEntry);
  return {relation,localHead:local.head,incomingHead:incoming.head,localEvents,incomingEvents,commonEvents,
    commonHead:commonEvents ? local.events[commonEvents-1].hash : null,
    localTail:tail(local.events),incomingTail:tail(incoming.events)};
}

export async function prepareHandoffAdvance(local, incoming, reviewed, now=Date.now()) {
  const comparison = await compareHandoff(local,incoming,now);
  guard(reviewed?.incomingHead === incoming.head,'Incoming head differs from the reviewed backup. Compare again.');
  if (comparison.relation === 'identical') {
    // An immediate retry after success sees the incoming head already applied.
    guard(reviewed.localHead === null || local.events.some(e => e.hash === reviewed.localHead),
      'Reviewed local head is absent from this history. Compare again.');
    return {ledger:local,changed:false,addedEvents:0};
  }
  guard(reviewed.localHead === local.head,'Local head changed after review. Compare again.');
  guard(comparison.relation === 'extension','Only a verified extension can advance this register. Comparison: ' + comparison.relation + '.');
  // A valid handoff may express the envelope or event fields in a different JSON
  // key order. Keep the recipient's original event representations in its prefix.
  const suffix = incoming.events.slice(comparison.commonEvents);
  return {ledger:{...local,head:incoming.head,events:[...local.events,...suffix]},changed:true,addedEvents:suffix.length};
}

export async function appendEvent(ledger, command, now=Date.now()) {
  const state = await walk(ledger,now);
  const seq = ledger.events.length + 1;
  guard(seq <= 512,'Register has reached the 512-event limit.');
  const at = new Date(now).toISOString();
  const previous = ledger.head;
  const clean = structuredClone(command);
  await apply(state,clean,now,seq);
  // Retain read compatibility for old register events while enforcing exact time on new writes.
  if (clean.type === 'register') guard(inputsByReceipt(clean.packet,clean.receipt),'Forecast inputs and review must be dated by the receipt.');
  const hash = await digest(JSON.stringify([seq,at,previous,clean]));
  const next = {format:FORMAT,head:hash,events:[...ledger.events,{seq,at,previous,command:clean,hash}]};
  checkEnvelope(next);
  return next;
}

// Compare the reviewed close in the same snapshot used for the write. The log
// keeps the existing reopen event, so both old and new readers can replay it.
export async function reopenReviewedClosure(ledger,command,closeHash,now=Date.now()) {
  const current = ledger.events.findLast(({command:c}) => c.id === command.id && c.reviewSeq === command.reviewSeq &&
    ['assign','close','reopen'].includes(c.type));
  guard(command.type === 'reopen' && current?.command.type === 'close' && current.command.observationId !== null &&
    current.hash === closeHash,'The reviewed evidence closure is no longer current for this task. Inspect the closure evidence again.');
  return appendEvent(ledger,command,now);
}

export async function report(ledger, asOf=new Date().toISOString(), now=Date.now()) {
  const cutoff = timestamp(asOf);
  guard(cutoff !== null && cutoff <= now,'Use a past or current as-of timestamp with explicit offset.');
  const forecasts = [], followUps = [], revisions = [], groups = new Map();
  const visible = await walk(ledger,now,cutoff);
  for (const f of visible.forecasts.values()) {
    const horizons = horizonResults(f,cutoff);
    const current = await digest(JSON.stringify(horizons));
    const reviews = f.reviews.map(r => ({...r,task:taskAtCutoff(r,f,cutoff),stale:r.snapshotSha256 !== current}));
    for (const r of reviews) {
      followUps.push({id:f.id, reviewSeq:r.reviewSeq, followUp:r.followUp, reviewer:r.reviewer, ...r.task});
    }
    forecasts.push({id:f.id,symbol:f.packet.asset.symbol,quoteCurrency:f.packet.asset.quoteCurrency,venue:f.packet.asset.venue,kind:f.packet.kind,registeredAt:new Date(f.registered).toISOString(),
      packetSha256:f.receipt.packetSha256,rootId:f.rootId,predecessorId:f.predecessorId,successorId:f.successorId,
      horizons,history:f.history,reviews});
    if (f.predecessorId !== null) {
      const parent = visible.forecasts.get(f.predecessorId);
      revisions.push({rootId:f.rootId,predecessorId:parent.id,successorId:f.id,
        registeredAt:new Date(f.registered).toISOString(),predecessorRegisteredAt:new Date(parent.registered).toISOString(),
        reason:f.reason,horizons:compareHorizons(parent,f,cutoff)});
      continue; // Related versions are not separate cases in the original cohort denominator.
    }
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
  const studies = [...visible.studies.values()].map(s => ({...s,sealHash:ledger.events[s.sealSeq-1].hash}));
  const trials = [...visible.trials.values()].map(t => ({...t,sealHash:ledger.events[t.sealSeq-1].hash}));
  return {format:'crypto-research-audit.v2',researchOnly:true,asOf,forecasts,cohorts,followUps,revisions,studies,...(trials.length ? {trials} : {}),
    limitation:'Times and authors are local declarations. Hashes detect damage, without authenticating custody or source content. Summaries describe scored horizons and show all missing cases.'};
}
