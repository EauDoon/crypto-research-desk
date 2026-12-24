import { $, element } from './app-utils.js';
import { sampleLedger } from './forecast-sample.js';
import { parseCoverageReport, parseLedger, parsePacket, refuseUtf16 } from './packet-parse.js';
import { emptyLedger, appendEvent, reopenReviewedClosure, verifyLedger, report, compareHandoff, prepareHandoffAdvance } from './forecast-ledger.js';
import { coverageAudit, verifyCoverage } from './forecast-coverage.js';
import { studyScorecard, trialScorecard } from './forecast-studies.js';
import { closureEvidence, resolutionReport, sourceAudit } from './forecast-sources.js';
import { timestamp } from './packet-validate.js';
import { HORIZONS, MAX_JSON_INPUT_BYTES } from './packet-constants.js';

let trialCard = null, studyCard = null, sources = null, coverage = null, handoff = null, changes;
let resolutionStale = false;
let closures = null, inspectedClosure = null;
let db, ledger, revision = 0, cutoff = '', selected = '', view, busy = false;
// The sample view has its own database and channel, so it cannot reach the operator's register.
const sample = new URLSearchParams(location.search).has('sample');
const STORAGE = 'crypto-research-forecast-register' + (sample ? '-sample' : '');
const field = (form, name) => $(form).elements.namedItem(name);
const label = value => String(value).replaceAll('_', ' ');
// Tables show an instant in words and keep the exact ISO value on the element.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function instant(value) {
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})(?::00(?:\.000)?|(:\d{2}(?:\.\d+)?))Z$/.exec(value);
  if (!parts) return null;
  const time = element('time', parts[3] + ' ' + MONTHS[Number(parts[2]) - 1] + ' ' + parts[1] + ' ' + parts[4] + (parts[5] ?? '') + ' UTC');
  time.dateTime = time.title = value;
  return time;
}
const stateTag = state => element('span', label(state), 'state state-' + state);
const valueOrDash = value => value ?? '—';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(STORAGE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('journal');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onblocked = () => reject(new Error('Close other register tabs and reload to open storage.'));
  });
}

function load() {
  return new Promise((resolve, reject) => {
    const request = db.transaction('journal').objectStore('journal').get('current');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function refreshStored() {
  const saved = await load();
  if (saved !== undefined && (!saved || !Number.isSafeInteger(saved.revision) || saved.revision < 1)) {
    throw new Error('Local register metadata failed verification. Stored data was preserved.');
  }
  const current = saved === undefined ? emptyLedger() : saved.ledger;
  await verifyLedger(current);
  revision = saved?.revision ?? 0;
  ledger = current;
  resolutionStale = false;
}

// All asynchronous hashing and validation finish before starting the transaction.
// IndexedDB serializes competing writes; the revision read and put are atomic.
// The sample alone overwrites, whichever tab wrote last.
function persist(next, expectedHead = ledger.head, overwrite = false) {
  return new Promise((resolve, reject) => {
    let stale = false;
    const transaction = db.transaction('journal', 'readwrite');
    const store = transaction.objectStore('journal');
    const current = store.get('current');
    current.onsuccess = () => {
      if (overwrite) revision = current.result?.revision ?? 0;
      if (!overwrite && ((current.result?.revision ?? 0) !== revision || (current.result?.ledger?.head ?? null) !== expectedHead)) {
        stale = true;
        transaction.abort();
      } else {
        store.put({ revision: revision + 1, ledger: next }, 'current');
      }
    };
    transaction.oncomplete = () => {
      revision++;
      ledger = next;
      changes?.postMessage(revision);
      resolve();
    };
    transaction.onabort = () => reject(stale
      ? new Error('Another tab saved changes. Choose Show latest and review the selected record before retrying.')
      : transaction.error ?? new Error('The register could not be saved.'));
  });
}

async function textFile(file, limit) {
  if (!file || !file.size || file.size > limit) throw new Error('Choose a nonempty file within the indicated size limit.');
  const bytes = await file.arrayBuffer();
  refuseUtf16(bytes);
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

function download(value, filename) {
  const data = value instanceof Uint8Array ? new Blob([value], { type: 'application/octet-stream' })
    : new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(data);
  const a = element('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function table(id, title, headings, rows, empty) {
  const target = $(id);
  target.replaceChildren();
  if (!rows.length) {
    target.append(element('p', empty));
    return;
  }
  const container = element('div', undefined, 'scroll');
  container.tabIndex = 0;
  container.setAttribute('role', 'region');
  container.setAttribute('aria-label', title);
  const grid = element('table');
  grid.append(element('caption', title));
  const head = grid.createTHead().insertRow();
  for (const heading of headings) {
    const th = element('th', heading);
    th.scope = 'col';
    head.append(th);
  }
  const body = grid.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const cell of row) {
      const td = tr.insertCell();
      if (cell instanceof Node) td.append(cell);
      else td.append(instant(cell) ?? String(valueOrDash(cell)));
    }
  }
  container.append(grid);
  target.append(container);
}

function selectOptions(select, choices) {
  const original = select.value;
  select.replaceChildren(...choices.map(([value, title]) => new Option(title, value)));
  if (choices.some(([key]) => key === original)) select.value = original;
}

function configureRegistration() {
  const select = field('register', 'predecessor');
  const revising = Boolean(select.value);
  $('revision-reason').hidden = !revising;
  field('register', 'reason').required = revising;
  const button = $('register').querySelector('button');
  button.textContent = revising ? 'Register revision' : 'Register forecast';
  button.disabled = Boolean(select.selectedOptions[0]?.disabled);
}

function listPredecessors() {
  const select = field('register', 'predecessor');
  const before = select.value;
  const tips = view.forecasts.filter(f => f.successorId === null);
  selectOptions(select, [['', 'Independent forecast'], ...tips.map(f => [f.id, 'Revise ' + f.id + ' · ' + f.symbol])]);
  // Keep an in-progress revision from silently becoming a new root on refresh.
  if (!cutoff && before && !tips.some(f => f.id === before)) {
    const unavailable = new Option(before + ' · already superseded; choose a current predecessor', before);
    unavailable.disabled = true;
    select.add(unavailable);
    select.value = before;
  }
  configureRegistration();
}

function showRevisionPair(edge) {
  const open = id => {
    const button = element('button', 'Open ' + id);
    button.type = 'button';
    button.addEventListener('click', () => {
      selected = id;
      renderRecord();
      $('forecast').focus();
    });
    return button;
  };
  $('revision-pair').replaceChildren(element('h4', edge.predecessorId + ' → ' + edge.successorId),
    open(edge.predecessorId), open(edge.successorId));
  table('revision-horizons', 'Horizon comparison', ['Predecessor target', 'Successor target', 'Comparison', 'Predecessor state', 'Successor state', 'Probability change (pp)', 'Brier change'],
    edge.horizons.map(h => [[h.predecessorHorizon, h.predecessorEndAt].filter(Boolean).join(' · '),
      [h.successorHorizon, h.successorEndAt].join(' · '), label(h.state), label(h.predecessorState), label(h.successorState),
      h.probabilityDeltaPoints?.map(delta => Number(delta.toFixed(6))).join(' / '), h.brierDelta?.toFixed(6)]), '');
}

function renderRevisions(record) {
  const chain = record ? view.revisions.filter(edge => edge.rootId === record.rootId) : [];
  $('revision-view').hidden = !chain.length;
  if (!chain.length) {
    $('revision-chain').replaceChildren();
    $('revision-pair').replaceChildren();
    $('revision-horizons').replaceChildren();
    $('family').textContent = '';
    return;
  }
  $('family').textContent = 'Original forecast ' + record.rootId + '. Selected record ' + record.id + '.';
  table('revision-chain', 'Registered revisions', ['Predecessor', 'Successor', 'Registered', 'Reason', 'Comparison'],
    chain.map(edge => {
      const compare = element('button', 'Compare ' + edge.predecessorId + ' → ' + edge.successorId);
      compare.type = 'button';
      compare.addEventListener('click', () => showRevisionPair(edge));
      return [edge.predecessorId, edge.successorId, edge.registeredAt, edge.reason, compare];
    }), '');
  showRevisionPair(chain.find(edge => edge.successorId === record.id) ?? chain[0]);
}

function currentHorizon(id) {
  return view.forecasts.find(f => f.id === selected)?.horizons.find(h => h.horizon === id);
}

function configureDecision() {
  const horizon = field('decide', 'observation').value.split(':')[0];
  const planned = Boolean(currentHorizon(horizon)?.resolution);
  selectOptions(field('decide', 'action'), [
    planned ? ['', 'Choose a decision'] : ['adjudicate', 'Select observation for scoring'],
    ['withdraw', 'Withdraw observation'],
  ]);
}

async function selectedResolutionReport() {
  const h = currentHorizon($('resolution-horizon').value);
  if (!h?.resolution || resolutionStale) throw new Error('Refresh the register and select a planned horizon.');
  const record = await resolutionReport(ledger, selected, h.horizon, view.asOf);
  await requireFreshLedger();
  return record;
}

function showResolution() {
  const h = currentHorizon($('resolution-horizon').value);
  const plan = h?.resolution;
  $('plan-resolution').querySelector('button').disabled = resolutionStale;
  $('plan-stale').hidden = !resolutionStale;
  $('resolution-panel').hidden = !plan;
  $('resolution-stale').hidden = !resolutionStale;
  $('resolution-detail').hidden = resolutionStale;
  $('resolution-readback').hidden = true;
  if (!plan || resolutionStale) return;
  const states = {before_target:'Before target close',collecting:'Collecting observations',resolved:'Resolved',
    conflicting:'Conflicting eligible observations',no_eligible_source:'No eligible source'};
  $('resolution-definition').textContent = 'Terminal price definition · ' + plan.definition;
  $('resolution-sources').textContent = 'Primary source ' + plan.primaryUrl + ' · Reserve source ' + (plan.reserveUrl ?? 'None');
  $('resolution-timing').textContent = 'Target close ' + h.endAt + ' · Exclusive receipt deadline ' + plan.deadline;
  const winner = plan.candidates.find(c => c.id === plan.selectedId);
  $('check-resolution-source').hidden = $('resolution-price-note').hidden = !winner;
  $('resolution-result').textContent = states[plan.status] + (winner ?
    ' · Selected ' + winner.tier + ' source ' + winner.sourceUrl + ' · Final price ' + h.observedPrice :
    (plan.tier ? ' · Tier ' + plan.tier : '') + ' · No final price at this cutoff');
  $('resolution-receipt').textContent = 'Sealed ' + plan.plannedAt + ' · Event ' + plan.planSeq + ' · SHA-256 ' +
    ledger.events[plan.planSeq - 1].hash + ' · Viewed as of ' + view.asOf;
  table('resolution-candidates', 'Candidate observations at the selected cutoff',
    ['Observation SHA-256', 'Source URL', 'Tier', 'Price', 'Recorded at', 'Disposition'],
    plan.candidates.map(c => [c.id, c.sourceUrl, c.tier ?? 'Unlisted', c.price, c.recordedAt,
      label(c.disposition) + (c.id === plan.selectedId ? ' · selected' : '')]), 'No observations recorded at this cutoff.');
}

function listResolutionHorizons(record) {
  const form = $('plan-resolution');
  if (form.dataset.caseId !== record.id) {
    form.reset();
    form.dataset.caseId = record.id;
  }
  const choices = horizons => horizons.map(h => [h.horizon, h.horizon + ' · ' + h.endAt]);
  const now = Date.now();
  const remaining = record.horizons.filter(h => !h.resolution && timestamp(h.endAt) > now);
  const select = field('plan-resolution', 'horizon');
  const drafting = [...form.querySelectorAll('input,textarea')].some(input => input.value.trim());
  const expiredDraft = drafting && !remaining.some(h => h.horizon === select.value);
  selectOptions(select, [...(expiredDraft ? [['', 'Choose an open horizon']] : []), ...choices(remaining)]);
  if (expiredDraft) select.value = '';
  $('resolution-setup').hidden = remaining.length === 0;
  selectOptions($('resolution-horizon'), choices(record.horizons.filter(h => h.resolution)));
  showResolution();
}

function renderRecord() {
  const record = view.forecasts.find(f => f.id === selected);
  $('record').hidden = !record;
  renderRevisions(record);
  if (!record) return;
  $('forecast').value = record.id;
  listResolutionHorizons(record);
  $('identity').replaceChildren([record.symbol, record.kind, record.venue, record.quoteCurrency, 'Registered '].join(' · '), instant(record.registeredAt) ?? record.registeredAt);
  table('horizons', 'Forecast outcomes', ['Horizon', 'End', 'State', 'Result', 'Brier', 'Observations'],
    record.horizons.map(h => [h.horizon, h.endAt, stateTag(h.state), h.outcome, h.brier, h.observations.length]), '');
  const captures = record.horizons.flatMap(h => h.observations.map(obs => {
    const event = record.history.find(e => e.type === 'observe' && e.observationId === obs.id && e.horizon === h.horizon);
    const save = element('button', 'Download ' + obs.id.slice(0,12));
    save.type = 'button';
    save.dataset.observation = h.horizon + ':' + obs.id;
    save.addEventListener('click', () => { void action(() => {
      download(ledger.events[event.seq - 1].command.capture, 'capture-' + obs.id + '.json');
      return 'Retained capture downloaded.';
    }); });
    const files = element('div');
    files.append(save);
    if (obs.sourceArtifactSha256) {
      const artifact = element('button', 'Download source (' + obs.sourceArtifactBytes + ' bytes)');
      artifact.type = 'button';
      artifact.addEventListener('click', () => { void action(() => {
        const encoded = ledger.events[event.seq - 1].command.artifact;
        download(Uint8Array.from(atob(encoded), c => c.charCodeAt(0)), 'source-' + obs.sourceArtifactSha256 + '.bin');
        return 'Original artifact downloaded.';
      }); });
      files.append(artifact, element('p', obs.sourceArtifactSha256));
    }
    return [h.horizon, obs.price, obs.sourceUrl, obs.capturedAt, obs.withdrawn ? 'Withdrawn' : obs.selected ? 'Selected' : 'Active', files];
  }));
  table('captures', 'Retained observations', ['Horizon', 'Price', 'Source', 'Captured', 'Status', 'Exact bytes'], captures, 'No observations retained.');
  const choices = [];
  for (const h of record.horizons) for (const obs of h.observations) {
    if (!obs.withdrawn) choices.push([h.horizon + ':' + obs.id, [h.horizon, obs.price, obs.sourceUrl, obs.id.slice(0,12)].join(' · ')]);
  }
  selectOptions(field('decide', 'observation'), choices);
  configureDecision();
  $('decide').querySelector('button').disabled = !choices.length;
  selectOptions(field('observe', 'horizon'), record.horizons.map(h => [h.horizon, h.horizon + ' · ' + h.endAt]));
  table('reviews', 'Filed reviews', ['Filed', 'Reviewer', 'Lesson', 'Follow-up', 'Status'],
    record.reviews.map(r => [r.at, r.reviewer, r.lesson, r.followUp, r.stale ? 'Scorecard changed' : 'Current']), 'No retrospective filed.');
  table('history', 'Audit trail', ['Sequence', 'Time', 'Action', 'Horizon', 'Evidence digest', 'Reason'],
    record.history.map(e => [e.seq, e.at, e.type, e.horizon, e.observationId ?? e.packetSha256, e.reason]), 'No recorded events.');
}

let selectedReview = null;

function activeTask() {
  return view.followUps.find(task => task.reviewSeq === selectedReview);
}

function configureFollowForm() {
  const act = field('follow-form', 'action').value;
  $('owner-label').hidden = $('due-label').hidden = act !== 'assign';
  field('follow-form', 'owner').required = field('follow-form', 'dueAt').required = act === 'assign';
  $('link-label').hidden = act !== 'close';
}

function inspectTask(seq, focus = false) {
  const changed = seq !== selectedReview;
  selectedReview = seq;
  const task = activeTask();
  $('follow-detail').hidden = !task;
  if (!task) return;
  const forecast = view.forecasts.find(f => f.id === task.id);
  const review = forecast.reviews.find(r => r.reviewSeq === seq);
  if (changed) $('follow-form').reset();
  $('follow-title').textContent = task.id + ' · review ' + seq;
  $('follow-context').textContent = task.followUp + ' — ' + task.reviewer + ', ' + review.at + '. ' + review.lesson;
  table('follow-log', 'Follow-up history', ['Time', 'Action', 'Operator', 'Note', 'Owner / due', 'Closure evidence'],
    task.log.map(e => [e.at, e.type, e.actor, e.note, [e.owner, e.dueAt].filter(Boolean).join(' · '),
      [e.horizon, e.observationId].filter(Boolean).join(' · ')]), 'No follow-up action recorded.');
  const actions = task.state === 'closed' ? [['reopen', 'Reopen follow-up']] :
    [['assign', task.state === 'assigned' ? 'Update assignment' : 'Assign follow-up'], ['close', 'Close follow-up']];
  selectOptions(field('follow-form', 'action'), actions);
  field('follow-form', 'owner').value = task.owner ?? '';
  field('follow-form', 'dueAt').value = task.dueAt ?? '';
  const evidence = [['', 'Process follow-up (no linked observation)']];
  for (const h of forecast.horizons) for (const o of h.observations) {
    if (!o.withdrawn) evidence.push([h.horizon + ':' + o.id,
      [h.horizon, o.price, o.sourceUrl, o.id.slice(0,12)].join(' · ')]);
  }
  selectOptions(field('follow-form', 'source'), evidence);
  configureFollowForm();
  if (focus) $('follow-title').focus();
}

function renderFollowUps() {
  const filter = $('follow-filter').value;
  const rows = view.followUps.filter(t => filter === 'all' || t.state === filter ||
    (filter === 'overdue' && t.overdue) || (filter === 'needsReview' && t.needsReview));
  table('follow-queue', 'Follow-ups across forecasts', ['Review', 'Follow-up', 'State', 'Owner', 'Due', 'Attention'],
    rows.map(t => {
      const inspect = element('button', t.id + ' · review ' + t.reviewSeq);
      inspect.type = 'button';
      inspect.addEventListener('click', () => inspectTask(t.reviewSeq, true));
      return [inspect, t.followUp, t.state, t.owner, t.dueAt,
        [t.overdue && 'Overdue', t.needsReview && 'Closure evidence withdrawn'].filter(Boolean).join(' · ')];
    }), 'No follow-ups match this view.');
  inspectTask(rows.some(t => t.reviewSeq === selectedReview) ? selectedReview : null);
}

function clearStudyCard() {
  studyCard = null;
  $('study-results').hidden = true;
  $('study-rows').replaceChildren();
}

function listStudyMembers() {
  const container = $('study-members');
  const chosen = new Set([...container.querySelectorAll('input:checked')].map(input => input.value));
  container.replaceChildren();
  const horizon = field('seal-study', 'horizon').value;
  const originals = view.forecasts.filter(f => f.predecessorId === null);
  for (const f of originals) {
    const option = element('input');
    option.type = 'checkbox';
    option.name = 'member';
    option.value = f.id;
    option.checked = chosen.has(f.id);
    const target = f.horizons.find(h => h.horizon === horizon);
    const line = element('label');
    line.append(option, element('span', [f.id, f.kind, target?.endAt ?? 'No target at this horizon'].join(' · ')));
    container.append(line);
  }
  if (!originals.length) container.append(element('p', 'Register an original forecast to build a roster.'));
}

function listStudies() {
  const studies = view.studies;
  const choices = studies.map(s => [s.id, [s.id, s.horizon, s.question].join(' · ')]);
  selectOptions(field('inspect-study', 'study'), choices);
  $('inspect-study').hidden = !choices.length;
  $('studies-empty').hidden = choices.length > 0;
  if (!cutoff) listStudyMembers();
}

function showStudyCard(card) {
  studyCard = card;
  const {study,summary} = card;
  $('study-title').textContent = study.id + ' · ' + study.horizon;
  $('study-question').textContent = study.question;
  $('study-progress').textContent = (summary.status === 'complete' ? 'Complete' : 'Incomplete') +
    ' · Scored ' + summary.scored + ' of ' + summary.expected + ' · Pending ' + summary.pending + ' · Unresolved ' + summary.unresolved;
  const comparisons = {below_uniform:'Below uniform',equals_uniform:'Equals uniform',above_uniform:'Above uniform'};
  $('study-scores').textContent = summary.meanBrier === null ? 'Study mean awaits every member’s outcome.' :
    'Mean Brier ' + scoreText(summary.meanBrier) + ' · Uniform reference ' + scoreText(summary.uniformBrier) +
    ' · ' + comparisons[summary.comparison] + '. Lower Brier scores are better.';
  table('study-rows', 'Sealed roster at the selected cutoff',
    ['Forecast', 'Packet SHA-256', 'Target close', 'State', 'Observed price', 'Outcome', 'Brier score'],
    card.rows.map(row => {
      const link = element('a', row.id);
      link.href = '#record-heading';
      link.addEventListener('click', () => { selected = row.id; renderRecord(); });
      return [link, row.packetSha256, row.endAt, label(row.state), row.observedPrice, row.outcome, scoreText(row.observedBrier)];
    }), 'No roster members.');
  const calibration = card.calibration;
  const explanations = {
    complete:'Compare the probabilities sealed before the closes with the share of scenarios that occurred. Each forecast contributes three related scenarios.',
    awaiting_outcomes:'Observed rates are withheld until every sealed forecast has a scored outcome.',
    conflicting_prices:'Observed rates are withheld because members disagree on the price of the same close.',
  };
  $('study-calibration-status').textContent = explanations[calibration.status];
  table('study-calibration', 'Scenario frequencies at ' + card.asOf,
    ['Forecast probability', 'Scenarios', 'Occurred', 'Observed frequency'],
    calibration.groups.map(group => [group.forecastPercent + '%', group.predictions, group.occurrences,
      group.observedPercent === null ? '—' : scoreText(group.observedPercent) + '%']), 'No forecast probabilities.');
  $('study-prefix').textContent = study.kind + ' · Sealed ' + study.sealedAt + ' · Event ' + study.sealSeq +
    ' · Seal hash ' + study.sealHash + ' · Cutoff ' + card.asOf + ' · ' + card.eventCount + ' events · Register head ' + card.head;
  $('study-limitation').textContent = card.limitation;
  $('study-results').hidden = false;
}

function draftTrialPairs() {
  return [...$('trial-pairs').children].map(row => ({
    reference:row.querySelector('[name=reference]').value, challenger:row.querySelector('[name=challenger]').value,
  }));
}

function editTrialPairs(pairs = draftTrialPairs()) {
  if (!pairs.length) pairs = [{reference:'',challenger:''}];
  const horizon = field('seal-trial','horizon').value;
  const now = Date.now();
  const choices = view.forecasts.filter(f => !f.predecessorId).flatMap(f => {
    const target = f.horizons.find(h => h.horizon === horizon);
    return target && timestamp(target.endAt) > now ? [[f.id,[f.id,f.symbol,f.venue,f.quoteCurrency,target.endAt].join(' · ')]] : [];
  });
  $('trial-pairs').replaceChildren();
  pairs.forEach((pair,index) => {
    const row = element('fieldset');
    row.append(element('legend','Pair ' + (index + 1)));
    for (const role of ['reference','challenger']) {
      const name = role === 'reference' ? 'Reference' : 'Challenger';
      const label = element('label',name + ' forecast');
      const input = element('select');
      input.name = role;
      input.required = true;
      const id = pair[role];
      selectOptions(input, [['','Choose a forecast'], ...choices]);
      if (id && !choices.some(([key]) => key === id)) input.add(new Option(id + ' · unavailable at this horizon',id));
      input.value = id;
      label.append(input);
      row.append(label);
    }
    const remove = element('button','Remove pair');
    remove.type = 'button';
    remove.disabled = pairs.length === 1;
    remove.addEventListener('click', () => editTrialPairs(draftTrialPairs().filter((_,i) => i !== index)));
    row.append(remove);
    $('trial-pairs').append(row);
  });
  $('add-trial-pair').disabled = pairs.length >= 64;
}

function listTrials() {
  const trials = view.trials ?? [];
  selectOptions(field('inspect-trial','trial'), trials.map(t => [t.id, [t.id,t.horizon,t.question].join(' · ')]));
  $('inspect-trial').hidden = !trials.length;
  $('trials-empty').hidden = Boolean(trials.length);
  if (!cutoff) editTrialPairs();
}

function clearTrialCard() {
  trialCard = null;
  $('trial-results').hidden = true;
  $('trial-rows').replaceChildren();
}

function trialRoleCell(role) {
  const cell = element('div');
  const link = element('a',role.id);
  link.href = '#record-heading';
  link.addEventListener('click', () => { selected = role.id; renderRecord(); });
  const evidence = element('details');
  evidence.append(element('summary','Evidence identifiers'),element('p','Packet SHA-256 ' + role.packetSha256),
    element('p','Observation SHA-256 ' + valueOrDash(role.observationId)));
  cell.append(link,element('p',label(role.state) + ' · Price ' + valueOrDash(role.observedPrice) + ' · Brier ' + valueOrDash(role.observedBrier) +
    ' · Outcome ' + valueOrDash(role.outcome)),evidence);
  return cell;
}

function showTrialCard(card) {
  const {trial,summary} = card;
  trialCard = card;
  const delta = value => value === null ? '—' : (value > 0 ? '+' : '') + String(value);
  const states = {awaiting_scores:'Awaiting both scores',price_mismatch:'Observed prices differ',comparable:'Comparable'};
  const results = {reference_lower:'Reference has lower mean loss',challenger_lower:'Challenger has lower mean loss',equal:'Equal mean loss'};
  $('trial-title').textContent = trial.id + ' · ' + trial.horizon;
  $('trial-question').textContent = trial.question;
  $('trial-progress').textContent = (summary.status === 'complete' ? 'Complete' : 'Incomplete') + ' · Comparable pairs ' + summary.comparable + ' of ' + summary.expected;
  $('trial-comparison').textContent = summary.meanDeltaBrier === null ? 'The mean difference awaits every pair at a common observed price.' :
    'Mean Brier difference ' + delta(summary.meanDeltaBrier) + ' (challenger minus reference) · ' + results[summary.comparison] + '.';
  table('trial-rows','Sealed pairs at the selected cutoff',['Pair','Target','Reference','Challenger','Comparison','Brier difference'],
    card.rows.map(row => [row.index,[row.symbol,row.venue,row.quoteCurrency,row.endAt].join(' · '),trialRoleCell(row.reference),
      trialRoleCell(row.challenger),states[row.status],delta(row.deltaBrier)]),'No sealed pairs.');
  $('trial-prefix').textContent = 'Sealed ' + trial.sealedAt + ' · Event ' + trial.sealSeq + ' · Seal hash ' + trial.sealHash +
    ' · Cutoff ' + card.asOf + ' · ' + card.eventCount + ' events · Register head ' + card.head;
  $('trial-limitation').textContent = card.limitation;
  $('trial-results').hidden = false;
}

const sourceStatus = {
  matched: 'Prices match', mismatch: 'Worksheet and tape disagree', conflicting_rows: 'Tape rows disagree',
  no_target: 'No row for this target', missing_artifact: 'No source file retained',
  unsupported_artifact: 'Unsupported source format', invalid_tape: 'Invalid quote tape',
};

function clearSources() {
  sources = null;
  $('source-results').hidden = true;
  $('source-rows').replaceChildren();
}

function sourceAuditRow(row) {
  const inspect = element('button', row.id + ' · ' + row.horizon);
  inspect.type = 'button';
  inspect.addEventListener('click', () => {
    selected = row.id;
    renderRecord();
    const key = row.horizon + ':' + row.observationId;
    if (!cutoff && !row.withdrawn) {
      field('decide', 'observation').value = key;
      configureDecision();
    }
    const capture = [...$('captures').querySelectorAll('button[data-observation]')].find(button => button.dataset.observation === key);
    capture?.focus();
  });
  const details = element('details');
  details.append(element('summary', 'Source identity'), element('p', [row.symbol, row.venue, row.quoteCurrency, row.endAt].join(' · ')),
    element('p', 'Register event ' + row.sequence + ' · ' + row.recordedAt), element('p', 'Source URL ' + row.sourceUrl),
    element('p', 'Worksheet SHA-256 ' + row.observationId),
    element('p', 'Source file SHA-256 ' + (row.sourceArtifactSha256 ?? '—')));
  const use = row.withdrawn ? 'Withdrawn' : row.scoredSource ? 'Active · used for scoring' : 'Active · outside score';
  const verdict = element('div', sourceStatus[row.status] ?? label(row.status));
  if (row.scoredSource && row.status !== 'matched') verdict.prepend(element('strong', 'Score needs review'), element('br'));
  const tape = element('div');
  for (const m of row.matches) tape.append(element('div', 'Row ' + m.row + ' · ' + m.price));
  if (!row.matches.length) tape.textContent = '—';
  return [inspect, use, row.worksheetPrice, tape, verdict, details];
}

function clearClosures() {
  closures = null;
  inspectedClosure = null;
  $('closure-results').hidden = true;
  $('closure-selected').hidden = true;
  $('closure-rows').replaceChildren();
  $('reopen-closure').reset();
}

function inspectClosure(row) {
  inspectedClosure = row;
  $('reopen-closure').reset();
  $('reopen-closure').hidden = Boolean(cutoff);
  $('closure-title').textContent = row.id + ' · review ' + row.reviewSeq + ' · close ' + row.closeSeq;
  $('closure-note').textContent = row.followUp + ' · Closed by ' + row.actor + ': ' + row.note;
  $('closure-receipt').textContent = row.closedAt + ' · Closure SHA-256 ' + row.closeHash;
  table('closure-source','Evidence named in this closure',
    ['Inspect retained files','Worksheet use','Worksheet price','Tape row and price','Readback','Provenance'],
    [sourceAuditRow(row.evidence)],'');
  $('closure-selected').hidden = false;
}

function showClosureRows() {
  inspectedClosure = null;
  $('closure-selected').hidden = true;
  const rows = $('closure-review-only').checked ? closures.rows.filter(r => r.needsReview) : closures.rows;
  table('closure-rows','Evidence-backed closures at the selected cutoff',
    ['Inspect closure','Follow-up','Closed at','Worksheet','Source readback'],
    rows.map(row => {
      const inspect = element('button',row.id + ' · review ' + row.reviewSeq);
      inspect.type = 'button';
      inspect.addEventListener('click',() => inspectClosure(row));
      return [inspect,row.followUp,row.closedAt,row.evidence.withdrawn ? 'Withdrawn' : 'Active',sourceStatus[row.evidence.status]];
    }),'No closures match this view.');
}

function showSourceRows() {
  if (!sources) return;
  const reviewOnly = $('source-review-only').checked;
  const rows = reviewOnly ? sources.rows.filter(row => row.scoredSource && row.status !== 'matched') : sources.rows;
  table('source-rows', reviewOnly ? 'Scored sources needing review' : 'Retained observations at the audit cutoff',
    ['Inspect forecast and horizon', 'Evidence use', 'Worksheet price', 'Tape row and price', 'Readback', 'Provenance'],
    rows.map(sourceAuditRow), reviewOnly ? 'No scored sources need review at this cutoff.' : 'No observations were retained by this cutoff.');
}

function showSources(result) {
  sources = result;
  const s = result.summary;
  $('source-summary').textContent = 'Retained observations ' + s.observations + ' · Scored sources ' + s.scoredSources +
    ' · Matched scored sources ' + s.matchedScoredSources + ' · Scored sources needing review ' + s.scoredSourcesNeedingReview;
  $('source-prefix').textContent = 'Cutoff ' + result.asOf + ' · ' + result.eventCount + ' events · Register head ' + (result.head ?? 'empty');
  showSourceRows();
  $('source-limitation').textContent = result.limitation;
  $('source-results').hidden = false;
}

function clearCoverage() {
  coverage = null;
  $('coverage-results').hidden = $('shared-model').hidden = true;
  $('shared-summary').textContent = '';
  $('coverage-verdict').hidden = true;
  $('coverage-summary').textContent = $('coverage-verdict').textContent = '';
  for (const id of ['coverage-groups', 'coverage-group', 'coverage-cases', 'shared-targets']) $(id).replaceChildren();
}

async function requireFreshLedger() {
  const saved = await load();
  if ((saved?.revision ?? 0) !== revision) {
    resolutionStale = true;
    showResolution();
    clearCoverage();
    clearClosures();
    clearSources();
    clearStudyCard();
    clearTrialCard();
    throw new Error('The register changed in another tab. Choose Show latest, then reapply any historical cutoff.');
  }
}

const scoreText = value => value == null ? '—' : Number(value.toPrecision(8)).toString();
const comparisonText = {
  no_eligible_cases: 'No eligible cases', below_uniform: 'Entire range below uniform',
  above_uniform: 'Entire range above uniform', equals_uniform: 'Equals uniform',
  includes_uniform: 'Range includes uniform',
};

function showSharedTargets(group) {
  const model = group.sharedTargets;
  $('shared-model').hidden = false;
  const range = (low, high) => low === high ? scoreText(low) + ' (fixed)' : scoreText(low) + ' to ' + scoreText(high);
  const independent = 'Independent-case mean Brier is ' + range(group.lowerMeanBrier, group.upperMeanBrier) + '. ';
  let summary;
  if (model.status === 'no_eligible_cases') {
    summary = 'No eligible cases at this cutoff.';
  } else if (model.status === 'inconsistent_evidence') {
    summary = independent + 'Shared-target mean withheld because accepted prices conflict.';
  } else {
    summary = independent + 'Shared-target mean Brier is ' + range(model.lowerMeanBrier, model.upperMeanBrier) + '. ' +
      comparisonText[model.comparison] + '.';
  }
  $('shared-summary').textContent = summary;
  const statuses = { free_price:'No accepted price', observed_price:'Anchored to accepted price',
    inconsistent_evidence:'Conflicting accepted prices' };
  table('shared-targets', 'Eligible targets for ' + group.kind + ' · ' + group.horizon,
    ['Instrument / venue', 'Target end', 'Forecasts', 'Scored / missing', 'Price constraint', 'Accepted prices',
      'Low / high witness price', 'Lowest mean Brier', 'Highest mean Brier'],
    model.targets.map(t => [[t.symbol, t.quoteCurrency, t.venue].join(' · '), t.endAt, t.caseIds.join(', '),
      t.scored + ' / ' + t.missing, statuses[t.status], t.observedPrices.join(', ') || '—',
      [valueOrDash(t.lowerWitnessPrice), valueOrDash(t.upperWitnessPrice)].join(' / '),
      scoreText(t.lowerMeanBrier), scoreText(t.upperMeanBrier)]), 'No eligible shared targets at this cutoff.');
}

function showCoverageCases() {
  const group = coverage?.groups[$('coverage-group').selectedIndex];
  if (!group) return;
  showSharedTargets(group);
  const rows = coverage.cases.filter(c => c.kind === group.kind && c.horizon === group.horizon);
  table('coverage-cases', 'Cases for ' + group.kind + ' · ' + group.horizon,
    ['Forecast', 'Target end', 'Outcome state', 'Eligibility', 'Observed Brier', 'Lowest Brier', 'Highest Brier'],
    rows.map(c => {
      const link = element('a', c.id);
      link.href = '#record-heading';
      link.addEventListener('click', () => { selected = c.id; renderRecord(); });
      return [link, c.endAt, label(c.state), label(c.eligibility), scoreText(c.observedBrier), scoreText(c.lowerBrier), scoreText(c.upperBrier)];
    }), 'No cases for this group.');
}

function showCoverage(result) {
  coverage = result;
  $('coverage-summary').textContent = 'Cutoff ' + result.asOf + ' · ' + result.eventCount + ' recorded events.';
  table('coverage-groups', 'Mean Brier bounds by original forecast cohort', ['Kind', 'Horizon', 'Registered', 'Eligible',
    'Scored', 'Missing', 'Excluded', 'Observed mean', 'Lowest mean', 'Highest mean', 'Uniform Brier', 'Comparison'],
    result.groups.map(g => [g.kind, g.horizon, g.registered, g.eligible, g.scored, g.missing,
      Object.entries(g.excluded).filter(([,n]) => n > 0).map(([k,n]) => label(k) + ' ' + n).join(', ') || 'None',
      scoreText(g.observedMeanBrier), scoreText(g.lowerMeanBrier), scoreText(g.upperMeanBrier), scoreText(g.uniformBrier), comparisonText[g.comparison]]),
    'No original forecasts were registered by this cutoff.');
  selectOptions($('coverage-group'), result.groups.map((g,i) => [String(i), g.kind + ' · ' + g.horizon]));
  $('coverage-group-label').hidden = result.groups.length === 0;
  showCoverageCases();
  $('coverage-results').hidden = false;
}

async function render() {
  if (handoff && (cutoff || revision !== handoff.revision || handoff.comparison.localHead !== ledger.head)) clearHandoff();
  clearCoverage();
  clearClosures();
  clearSources();
  clearStudyCard();
  clearTrialCard();
  view = await report(ledger, cutoff || new Date().toISOString());
  $('summary').replaceChildren(view.forecasts.length + ' forecast' + (view.forecasts.length === 1 ? '' : 's') + ' as of ', instant(view.asOf) ?? view.asOf, '.');
  $('first-run').hidden = sample || ledger.events.length > 0;
  document.querySelectorAll('[data-current]').forEach(el => { el.hidden = Boolean(cutoff); });
  const queue = view.forecasts.flatMap(f => f.horizons.map(h => ({ id: f.id, ...h })));
  queue.sort((a, b) => Date.parse(a.endAt) - Date.parse(b.endAt) || a.id.localeCompare(b.id));
  table('queue', 'Horizons in due-date order', ['Forecast', 'Horizon', 'End', 'State'], queue.map(h => {
    const link = element('a', h.id);
    link.href = '#record-heading';
    link.addEventListener('click', () => { selected = h.id; renderRecord(); });
    return [link, h.horizon, h.endAt, stateTag(h.state)];
  }), 'No forecasts are registered at this cutoff.');
  const choices = view.forecasts.map(f => [f.id, f.id + ' · ' + f.symbol]);
  selectOptions($('forecast'), choices);
  if (!choices.some(([id]) => id === selected)) selected = choices[0]?.[0] ?? '';
  renderRecord();
  renderFollowUps();
  listPredecessors();
  listStudies();
  listTrials();
  table('cohorts', 'Coverage of original registrations by cohort', ['Kind', 'Horizon', 'Scored / total', 'States', 'Mean Brier'],
    view.cohorts.map(c => [c.kind, c.horizon, c.scored + ' / ' + c.total,
      Object.entries(c.states).map(([k,n]) => label(k) + ' ' + n).join(', '), c.meanBrier?.toFixed(4)]), 'No cohorts at this cutoff.');
}

async function action(fn) {
  if (busy) return;
  busy = true;
  $('workspace').inert = true;
  $('error').hidden = true;
  try {
    const message = await fn();
    if (message) $('status').textContent = message;
  } catch (error) {
    $('error').textContent = error.message;
    $('error').hidden = false;
    $('error').focus();
  } finally {
    $('workspace').inert = false;
    busy = false;
  }
}
function submit(id, run) {
  $(id).addEventListener('submit', event => {
    event.preventDefault();
    void action(run);
  });
}
function click(id, run) { $(id).addEventListener('click', () => { void action(run); }); }

async function recordCommand(command) {
  if (cutoff) throw new Error('Show latest before recording an event.');
  const next = await appendEvent(ledger, command);
  await persist(next);
  if (command.type !== 'seal-study' && command.type !== 'seal-trial') selected = command.id;
  await render();
}

field('register', 'predecessor').addEventListener('change', configureRegistration);
submit('register', async () => {
  const source = parsePacket(await textFile(field('register', 'packet').files[0], MAX_JSON_INPUT_BYTES));
  const receiptFile = field('register', 'receipt').files[0];
  const bundle = source?.format === 'crypto-research-bundle.v1';
  if (bundle && Object.keys(source).length !== 3) throw new Error('Unexpected packet bundle fields.');
  if (bundle && receiptFile) throw new Error('The bundle includes a receipt. Clear the separate receipt field.');
  const receipt = bundle ? source.receipt : parsePacket(await textFile(receiptFile, 65536));
  const predecessorId = field('register', 'predecessor').value;
  const command = { type: predecessorId ? 'supersede' : 'register', id: field('register', 'id').value.trim(),
    packet: bundle ? source.packet : source, receipt };
  if (predecessorId) Object.assign(command, { predecessorId, reason: field('register', 'reason').value.trim() });
  await recordCommand(command);
  $('register').reset();
  field('register', 'predecessor').value = '';
  listPredecessors();
  return predecessorId ? 'Revision registered in local storage.' : 'Forecast registered in local storage.';
});
$('resolution-horizon').addEventListener('change', showResolution);
$('resolution-setup').addEventListener('toggle', () => {
  const record = view?.forecasts.find(f => f.id === selected);
  if ($('resolution-setup').open && record) listResolutionHorizons(record);
});
field('decide', 'observation').addEventListener('change', configureDecision);
submit('plan-resolution', async () => {
  const val = name => field('plan-resolution', name).value.trim();
  const horizon = val('horizon');
  const target = currentHorizon(horizon);
  if (!target || timestamp(target.endAt) <= Date.now()) {
    listResolutionHorizons(view.forecasts.find(f => f.id === selected));
    throw new Error('The selected horizon has closed. Choose an open horizon to seal a plan.');
  }
  await requireFreshLedger();
  await recordCommand({type:'plan-resolution',id:selected,horizon,definition:val('definition'),
    primaryUrl:val('primaryUrl'),reserveUrl:val('reserveUrl') || null,deadline:val('deadline')});
  $('plan-resolution').reset();
  listResolutionHorizons(view.forecasts.find(f => f.id === selected));
  $('resolution-horizon').value = horizon;
  showResolution();
  return 'Resolution plan sealed.';
});
click('check-resolution-source', async () => {
  const {selectedSourceReadback:check} = await selectedResolutionReport();
  if (!check) throw new Error('This cutoff has no selected observation to check.');
  $('resolution-readback').textContent = (sourceStatus[check.status] ?? label(check.status)) +
    (check.needsReview ? ' · Score source needs review' : '') +
    check.matches.map(m => ' · Tape row ' + m.row + ' price ' + m.price).join('') +
    (check.sourceArtifactSha256 ? ' · Source file SHA-256 ' + check.sourceArtifactSha256 : '');
  $('resolution-readback').hidden = false;
  return 'Selected source readback completed.';
});
click('export-resolution', async () => {
  const record = await selectedResolutionReport();
  download(JSON.stringify(record), 'resolution-' + selected + '-' + $('resolution-horizon').value + '.json');
  return 'Resolution record downloaded.';
});
submit('observe', async () => {
  const capture = await textFile(field('observe', 'capture').files[0], 16384);
  const command = { type: 'observe', id: selected, horizon: field('observe', 'horizon').value, capture };
  const artifact = field('observe', 'artifact').files[0];
  if (artifact) {
    if (!artifact.size || artifact.size > 65536) throw new Error('Choose a nonempty source artifact up to 64 KiB.');
    const bytes = new Uint8Array(await artifact.arrayBuffer());
    command.artifact = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
  }
  await recordCommand(command);
  field('observe', 'artifact').value = '';
  field('observe', 'capture').value = '';
  return 'Observation retained.';
});
click('worksheet', () => {
  const f = view.forecasts.find(item => item.id === selected);
  const h = f.horizons.find(item => item.horizon === field('observe', 'horizon').value);
  download({ symbol: f.symbol, quoteCurrency: f.quoteCurrency, venue: f.venue, observedAt: h.endAt,
    capturedAt: null, price: null, sourceUrl: null }, 'capture-' + h.horizon + '.json');
  return 'Capture worksheet downloaded.';
});
submit('decide', async () => {
  const [horizon, observationId] = field('decide', 'observation').value.split(':');
  await recordCommand({ type: field('decide', 'action').value, id: selected, horizon, observationId,
    reason: field('decide', 'reason').value.trim() });
  field('decide', 'reason').value = '';
  return 'Evidence decision recorded.';
});
submit('review', async () => {
  await recordCommand({ type: 'review', id: selected, reviewer: field('review', 'reviewer').value.trim(),
    lesson: field('review', 'lesson').value.trim(), followUp: field('review', 'followUp').value.trim() });
  $('review').reset();
  return 'Retrospective filed.';
});
$('follow-filter').addEventListener('change', renderFollowUps);
field('follow-form', 'action').addEventListener('change', configureFollowForm);
click('follow-snapshot', () => {
  const task = activeTask();
  const forecast = view.forecasts.find(f => f.id === task.id);
  const review = forecast.reviews.find(r => r.reviewSeq === selectedReview);
  download({ forecast: task.id, reviewSeq: review.reviewSeq, at: review.at, reviewer: review.reviewer,
    snapshot: review.snapshot, snapshotSha256: review.snapshotSha256 }, 'filed-scorecard-' + task.id + '-' + review.reviewSeq + '.json');
  return 'Filed score snapshot downloaded.';
});
submit('follow-form', async () => {
  const task = activeTask();
  const val = name => field('follow-form', name).value.trim();
  const command = { type: val('action'), id: task.id, reviewSeq: task.reviewSeq, actor: val('actor'), note: val('note') };
  if (command.type === 'assign') Object.assign(command, { owner: val('owner'), dueAt: val('dueAt') });
  if (command.type === 'close') {
    const [horizon, observationId] = val('source').split(':');
    Object.assign(command, { horizon: horizon || null, observationId: observationId ?? null });
  }
  await recordCommand(command);
  field('follow-form', 'note').value = '';
  return 'Follow-up action recorded.';
});
$('forecast').addEventListener('change', () => { selected = $('forecast').value; renderRecord(); });
submit('filter', async () => {
  const raw = field('filter', 'cutoff').value.trim();
  const ms = timestamp(raw);
  if (ms === null || ms > Date.now()) throw new Error('Enter a past or current timestamp with an explicit offset.');
  cutoff = new Date(ms).toISOString();
  await render();
  return 'Viewing historical records. Choose Show latest to resume recording.';
});
click('latest', async () => {
  await refreshStored();
  cutoff = '';
  field('filter', 'cutoff').value = '';
  await render();
  return 'Viewing the latest local records.';
});
selectOptions(field('seal-trial','horizon'), HORIZONS.map(h => [h.id,h.label]));
field('seal-trial','horizon').addEventListener('change', () => editTrialPairs());
$('add-trial-pair').addEventListener('click', () => editTrialPairs([...draftTrialPairs(),{reference:'',challenger:''}]));
submit('load-trial', async () => {
  const plan = parsePacket(await textFile(field('load-trial','plan').files[0],65536));
  const exact = (obj,keys) => obj && typeof obj === 'object' && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k));
  if (!exact(plan,['id','question','horizon','pairs']) || typeof plan.id !== 'string' || typeof plan.question !== 'string' ||
      !HORIZONS.some(h => h.id === plan.horizon) || !Array.isArray(plan.pairs) || !plan.pairs.length || plan.pairs.length > 64 ||
      !plan.pairs.every(pair => exact(pair,['reference','challenger']) && typeof pair.reference === 'string' && typeof pair.challenger === 'string')) {
    throw new Error('Use a JSON plan with id, question, horizon and 1 to 64 pairs. Each pair names a reference and challenger.');
  }
  await requireFreshLedger();
  for (const key of ['id','question','horizon']) field('seal-trial',key).value = plan[key];
  editTrialPairs(plan.pairs);
  return 'Trial plan loaded. Review the roles before sealing.';
});
submit('seal-trial', async () => {
  await requireFreshLedger();
  const val = key => field('seal-trial',key).value.trim();
  const id = val('id');
  await recordCommand({type:'seal-trial',id,question:val('question'),horizon:val('horizon'),pairs:draftTrialPairs()});
  $('seal-trial').reset();
  $('load-trial').reset();
  editTrialPairs([]);
  field('inspect-trial','trial').value = id;
  return 'Paired trial sealed.';
});
field('inspect-trial','trial').addEventListener('change', clearTrialCard);
submit('inspect-trial', async () => {
  clearTrialCard();
  const card = await trialScorecard(ledger,field('inspect-trial','trial').value,view.asOf);
  await requireFreshLedger();
  showTrialCard(card);
  return 'Trial scorecard calculated for ' + card.asOf + '.';
});
click('export-trial', async () => {
  await requireFreshLedger();
  if (!trialCard) throw new Error('Inspect the trial at the selected cutoff before exporting.');
  download(JSON.stringify(trialCard),'trial-' + trialCard.trial.id + '-scorecard.json');
  return 'Trial scorecard downloaded.';
});
selectOptions(field('seal-study', 'horizon'), HORIZONS.map(h => [h.id,h.label]));
field('seal-study', 'horizon').addEventListener('change', listStudyMembers);
submit('seal-study', async () => {
  const id = field('seal-study', 'id').value.trim();
  const members = [...$('study-members').querySelectorAll('input:checked')].map(input => input.value);
  await recordCommand({type:'seal-study',id,question:field('seal-study', 'question').value.trim(),
    horizon:field('seal-study', 'horizon').value,members});
  $('seal-study').reset();
  listStudyMembers();
  field('inspect-study', 'study').value = id;
  return 'Study sealed. Inspect the scorecard to review its fixed roster.';
});
field('inspect-study', 'study').addEventListener('change', clearStudyCard);
submit('inspect-study', async () => {
  clearStudyCard();
  const card = await studyScorecard(ledger, field('inspect-study', 'study').value, view.asOf);
  await requireFreshLedger();
  showStudyCard(card);
  return 'Study scorecard calculated for ' + card.asOf + '.';
});
click('export-study', async () => {
  await requireFreshLedger();
  if (!studyCard) throw new Error('Inspect the study at the selected cutoff before exporting.');
  download(JSON.stringify(studyCard), 'study-' + studyCard.study.id + '-scorecard.json');
  return 'Study scorecard downloaded.';
});
click('run-closures', async () => {
  clearClosures();
  const result = await closureEvidence(ledger,view.asOf);
  await requireFreshLedger();
  closures = result;
  const {closed,evidenceLinked,procedureOnly,needsReview} = result.summary;
  $('closure-summary').textContent = closed + ' closed · ' + evidenceLinked + ' evidence-linked · ' + procedureOnly +
    ' procedure-only · ' + needsReview + ' need review · As of ' + result.asOf;
  $('closure-limitation').textContent = result.limitation;
  showClosureRows();
  $('closure-results').hidden = false;
  return 'Closure evidence reviewed at the selected cutoff.';
});
$('closure-review-only').addEventListener('change',showClosureRows);
click('export-closures', async () => {
  await requireFreshLedger();
  if (!closures) throw new Error('Review closure evidence before exporting.');
  download(JSON.stringify(closures),'closure-evidence.json');
  return 'Closure evidence report downloaded.';
});
submit('reopen-closure', async () => {
  await requireFreshLedger();
  if (cutoff || !inspectedClosure) throw new Error('Inspect a closure in the latest view before reopening.');
  const {id,reviewSeq,closeHash} = inspectedClosure;
  const command = {type:'reopen',id,reviewSeq,actor:field('reopen-closure','actor').value.trim(),
    note:field('reopen-closure','note').value.trim()};
  const next = await reopenReviewedClosure(ledger,command,closeHash);
  await persist(next);
  await render();
  $('follow-filter').value = 'all';
  renderFollowUps();
  inspectTask(reviewSeq,true);
  return 'Reviewed closure reopened.';
});
$('source-review-only').addEventListener('change', showSourceRows);
click('run-sources', async () => {
  clearSources();
  const result = await sourceAudit(ledger, view.asOf);
  await requireFreshLedger();
  showSources(result);
  return 'Source audit calculated for ' + result.asOf + '.';
});
click('export-sources', async () => {
  await requireFreshLedger();
  if (!sources) throw new Error('Run the source audit at the selected cutoff before exporting.');
  download(JSON.stringify(sources), 'forecast-source-audit.json');
  return 'Source audit downloaded.';
});
$('coverage-group').addEventListener('change', showCoverageCases);
click('run-coverage', async () => {
  clearCoverage();
  const result = await coverageAudit(ledger, view.asOf);
  await requireFreshLedger();
  showCoverage(result);
  return 'Coverage audit calculated for ' + result.asOf + '.';
});
click('export-coverage', async () => {
  await requireFreshLedger();
  if (!coverage) throw new Error('Run the audit at the selected cutoff before exporting.');
  download(JSON.stringify(coverage), 'forecast-coverage-audit.json');
  return 'Coverage audit downloaded.';
});
submit('verify-coverage', async () => {
  $('coverage-verdict').hidden = true;
  $('coverage-verdict').textContent = '';
  const archive = parseCoverageReport(await textFile(field('verify-coverage', 'archive').files[0], 4 * 1024 * 1024));
  if (cutoff && timestamp(archive?.asOf) > timestamp(cutoff)) throw new Error('The audit is newer than the selected cutoff. Choose Show latest to verify it.');
  const checked = await verifyCoverage(ledger, archive);
  await requireFreshLedger();
  $('coverage-verdict').textContent = 'Verified against ' + checked.eventCount + ' events at ' + checked.asOf +
    '. Ledger digest ' + (checked.head ?? 'empty register') + '.';
  $('coverage-verdict').hidden = false;
  return 'Coverage audit verified.';
});
click('report', async () => {
  await requireFreshLedger();
  download(view, 'forecast-report.json');
  return 'As-of report downloaded.';
});
click('backup', async () => {
  await refreshStored();
  await render();
  download(JSON.stringify(ledger), 'forecast-register-backup.json');
  return 'Full local register backup downloaded.';
});
function clearHandoff() {
  handoff = null;
  $('handoff-preview').hidden = $('apply-handoff').hidden = true;
  for (const id of ['handoff-relation', 'handoff-instruction', 'handoff-positions', 'handoff-local', 'handoff-incoming']) $(id).replaceChildren();
}

const relationText = {
  extension: ['Incoming history extends this register', 'Applying will retain every local event and add the incoming events shown below.'],
  identical: ['Identical histories', 'This register already contains the entire incoming history.'],
  incoming_behind: ['Incoming history is behind', 'This register already includes all incoming events and has additional local events.'],
  diverged: ['Histories have diverged', 'Both registers contain events after their common history. Keep both backups for separate review.'],
};

function renderHandoff(c) {
  const [heading, detail] = relationText[c.relation];
  $('handoff-relation').textContent = heading;
  $('handoff-instruction').textContent = detail;
  table('handoff-positions', 'Verified history boundaries', ['History', 'Events', 'Head digest'],
    [['Common history', c.commonEvents, c.commonHead ?? 'Empty history'], ['Local register', c.localEvents, c.localHead ?? 'Empty history'],
      ['Incoming handoff', c.incomingEvents, c.incomingHead ?? 'Empty history']], '');
  for (const [id, title, tail] of [['handoff-local', 'Local events after common history', c.localTail],
    ['handoff-incoming', 'Incoming events after common history', c.incomingTail]]) {
    table(id, title, ['Sequence', 'Recorded at', 'Action', 'Forecast', 'Detail', 'Event digest'],
      tail.map(e => [e.seq, e.at, e.type, e.id, e.detail, e.hash]), title + ': none.');
  }
  $('handoff-preview').hidden = false;
  $('apply-handoff').hidden = c.relation !== 'extension';
}

const incomingFile = field('handoff', 'incoming');
incomingFile.addEventListener('input', clearHandoff);
incomingFile.addEventListener('change', clearHandoff);
submit('handoff', async () => {
  clearHandoff();
  if (cutoff) throw new Error('Choose Show latest before comparing a handoff.');
  const file = incomingFile.files[0];
  const incoming = parseLedger(await textFile(file, 4 * 1024 * 1024));
  const comparison = await compareHandoff(ledger, incoming);
  await requireFreshLedger();
  if (incomingFile.files[0] !== file) throw new Error('The incoming file changed. Preview it again.');
  handoff = {file, incoming, comparison, revision};
  renderHandoff(comparison);
  return 'Handoff comparison verified.';
});
click('apply-handoff', async () => {
  const reviewed = handoff;
  if (!reviewed || cutoff || reviewed.revision !== revision || reviewed.file !== incomingFile.files[0] ||
      reviewed.comparison.relation !== 'extension') {
    clearHandoff();
    throw new Error('Preview an extension against the latest register before applying.');
  }
  // Apply the in-memory verified snapshot; never reopen the selected file here.
  const {localHead, incomingHead} = reviewed.comparison;
  try {
    await requireFreshLedger();
    const next = await prepareHandoffAdvance(ledger, reviewed.incoming, {localHead, incomingHead});
    if (reviewed !== handoff || reviewed.file !== incomingFile.files[0]) throw new Error('The handoff changed. Preview it again.');
    if (next.changed) await persist(next.ledger, localHead);
    clearHandoff();
    await render();
    return 'Handoff applied. Added ' + next.addedEvents + ' events.';
  } catch (err) {
    clearHandoff();
    throw err;
  }
});
submit('restore', async () => {
  if (cutoff || ledger.events.length) throw new Error('Restore requires an empty register in the latest view.');
  const next = parseLedger(await textFile(field('restore', 'bundle').files[0], 4 * 1024 * 1024));
  await verifyLedger(next);
  await persist(next);
  await render();
  $('restore').reset();
  return 'Backup verified and restored.';
});

void action(async () => {
  db = await openDatabase();
  if (typeof BroadcastChannel === 'function') {
    changes = new BroadcastChannel(STORAGE + '-changes');
    changes.onmessage = event => {
      if (event.data !== revision) {
        if (event.data > revision) {
          resolutionStale = true;
          if (view) showResolution();
        }
        clearCoverage();
        if (closures) {
          clearClosures();
          $('status').textContent = 'Another tab changed the register. Choose Show latest and review closure evidence again.';
        }
        if (trialCard) {
          clearTrialCard();
          $('status').textContent = 'Another tab changed the register. Choose Show latest and inspect the trial again.';
        }
        if (studyCard) {
          clearStudyCard();
          $('status').textContent = 'Another tab changed the register. Choose Show latest and inspect the study again.';
        }
        if (sources) {
          clearSources();
          $('status').textContent = 'Another tab changed the register. Choose Show latest and run the source audit again.';
        }
        if (handoff) {
          clearHandoff();
          $('status').textContent = 'Another tab changed the register. Choose Show latest and preview the handoff again.';
        }
      }
    };
  }
  if (sample) {
    // The stored sample is replaced unread, so an old or damaged copy can never block the page.
    $('sample-banner').hidden = false;
    await persist(await sampleLedger(), null, true);
  } else await refreshStored();
  await render();
  $('workspace').hidden = false;
  return sample ? 'Sample register ready.' : 'Local register ready.';
});
