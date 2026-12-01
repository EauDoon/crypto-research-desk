import { report } from './forecast-ledger.js';
import { timestamp } from './packet-validate.js';
import { SCALE, compareUniform } from './forecast-targets.js';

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
    summary:{expected,scored,pending,unresolved:expected-pending-scored,status:complete ? 'complete' : 'incomplete',
      meanBrier:complete ? totalUnits/(expected*SCALE) : null,uniformBrier:2/3,
      comparison:complete ? compareUniform(totalUnits,totalUnits,expected) : 'awaiting_outcomes'},
    limitation:'Each sealed member has equal weight. A mean requires every selected horizon to have a score. Each score uses the register’s selected worksheet. The source readback audit can still flag that worksheet for review. Uniform Brier is a fixed arithmetic reference for three categories. Sealing is local custody, not independent proof of timing, representative selection or forecasting skill.'};
}
