import { report } from './forecast-ledger.js';
import { timestamp } from './packet-validate.js';
import { SCALE, compareUniform } from './forecast-targets.js';

// A study fixes its original forecasts before every enrolled target closes.
// Read probabilities only from that sealed prefix. Outcomes are the register's
// selected observations at the requested evaluation cutoff.
function withheldCalibration(ledger, study, rows) {
  const packets = new Map();
  for (const {command} of ledger.events.slice(0, study.sealSeq)) {
    if (command.type === 'register') packets.set(command.id, command.packet);
  }
  const counts = new Map(), prices = new Map();
  let status = 'complete';
  for (const row of rows) {
    const packet = packets.get(row.id);
    const horizon = packet.horizons.find(item => item.id === study.horizon);
    if (row.state === 'scored') {
      const {symbol, venue, quoteCurrency} = packet.asset;
      const target = JSON.stringify([symbol, venue, quoteCurrency, timestamp(horizon.endAt)]);
      if (prices.has(target) && prices.get(target) !== row.observedPrice) status = 'conflicting_prices';
      prices.set(target, row.observedPrice);
    } else if (status === 'complete') status = 'awaiting_outcomes';
    for (const {label, probability} of horizon.scenarios) {
      const group = counts.get(probability) ?? {predictions:0, occurrences:0};
      group.predictions++;
      if (row.state === 'scored' && row.outcome === label) group.occurrences++;
      counts.set(probability, group);
    }
  }
  const groups = [...counts].sort(([a], [b]) => a-b).map(([forecastPercent, group]) => ({
    forecastPercent, predictions:group.predictions,
    occurrences:status === 'complete' ? group.occurrences : null,
    observedPercent:status === 'complete' ? 100 * group.occurrences / group.predictions : null,
  }));
  return {status, groups};
}

export async function studyScorecard(ledger,id,asOf=new Date().toISOString(),now=Date.now()) {
  const snapshot = await report(ledger,asOf,now);
  const study = snapshot.studies.find(s=>s.id === id);
  if (!study) throw new Error('Study is unknown at this cutoff.');
  const byId = new Map(snapshot.forecasts.map(f=>[f.id,f]));
  const rows = [];
  let totalUnits = 0, scored = 0, pending = 0;
  for (const member of study.members) {
    const forecast = byId.get(member);
    const h = forecast.horizons.find(h=>h.horizon === study.horizon);
    const used = h.state === 'scored';
    const units = used ? Math.round(h.brier*SCALE) : null;
    if (used) {totalUnits += units; scored++;}
    else if (h.state === 'not_matured') pending++;
    rows.push({id:member,packetSha256:forecast.packetSha256,endAt:h.endAt,state:h.state,
      observedPrice:h.observedPrice ?? null,outcome:h.outcome ?? null,observationId:h.captureSha256 ?? null,
      observedBrier:used ? units/SCALE : null});
  }
  const expected = rows.length, complete = scored === expected;
  const cutoff = timestamp(snapshot.asOf);
  const events = ledger.events.filter(e=>timestamp(e.at) <= cutoff);
  return {format:'crypto-research-study-scorecard.v1',asOf:new Date(cutoff).toISOString(),
    head:events.at(-1).hash,eventCount:events.length,study,rows,
    calibration:withheldCalibration(ledger, study, rows),
    summary:{expected,scored,pending,unresolved:expected-pending-scored,status:complete ? 'complete' : 'incomplete',
      meanBrier:complete ? totalUnits/(expected*SCALE) : null,uniformBrier:2/3,
      comparison:complete ? compareUniform(totalUnits,totalUnits,expected) : 'awaiting_outcomes'},
    limitation:'Each sealed member has equal weight. A mean requires every selected horizon to have a score. Each score uses the register’s selected worksheet. The source readback audit can still flag that worksheet for review. Uniform Brier is a fixed arithmetic reference for three categories. Sealing is local custody, not independent proof of timing, representative selection or forecasting skill.'};
}

function trialRole(forecast, horizon) {
  const h = forecast.horizons.find(h => h.horizon === horizon);
  return {id:forecast.id,packetSha256:forecast.packetSha256,state:h.state,observedPrice:h.observedPrice ?? null,
    outcome:h.outcome ?? null,observationId:h.captureSha256 ?? null,observedBrier:h.state === 'scored' ? Math.round(h.brier*SCALE)/SCALE : null};
}

export async function trialScorecard(ledger,id,asOf=new Date().toISOString(),now=Date.now()) {
  const snapshot = await report(ledger,asOf,now);
  const trial = snapshot.trials?.find(t => t.id === id);
  if (!trial) throw new Error('Trial is unknown at this cutoff.');
  const forecasts = new Map(snapshot.forecasts.map(f => [f.id,f]));
  const rows = [];
  let totalUnits = 0, comparable = 0;
  for (const pair of trial.pairs) {
    const f = forecasts.get(pair.reference);
    const reference = trialRole(f,trial.horizon), challenger = trialRole(forecasts.get(pair.challenger),trial.horizon);
    const endAt = f.horizons.find(h => h.horizon === trial.horizon).endAt;
    let status = 'awaiting_scores', deltaBrier = null;
    if (reference.state === 'scored' && challenger.state === 'scored') {
      status = 'price_mismatch';
      if (reference.observedPrice === challenger.observedPrice) {
        const units = Math.round(challenger.observedBrier*SCALE) - Math.round(reference.observedBrier*SCALE);
        deltaBrier = units/SCALE;
        totalUnits += units;
        comparable++;
        status = 'comparable';
      }
    }
    rows.push({index:rows.length+1,symbol:f.symbol,venue:f.venue,quoteCurrency:f.quoteCurrency,endAt,
      reference,challenger,status,deltaBrier});
  }
  const expected = rows.length, complete = expected === comparable;
  let comparison = 'awaiting_pairs';
  if (complete) comparison = totalUnits < 0 ? 'challenger_lower' : totalUnits > 0 ? 'reference_lower' : 'equal';
  const events = ledger.events.filter(e => timestamp(e.at) <= timestamp(asOf));
  return {format:'crypto-research-paired-trial.v1',asOf:new Date(timestamp(asOf)).toISOString(),head:events.at(-1).hash,
    eventCount:events.length,trial,rows,summary:{expected,comparable,status:complete ? 'complete' : 'incomplete',
      meanDeltaBrier:complete ? totalUnits/(expected*SCALE) : null,comparison},
    limitation:'Delta is challenger minus reference Brier loss, equally weighted per predeclared target. Every pair requires two scored worksheets with the same numerical price. Use source readback to inspect either worksheet. The local trial cannot authenticate custody or establish forecasting skill.'};
}
