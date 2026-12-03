import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { appendEvent,emptyLedger,report,verifyLedger,compareHandoff } from '../web/forecast-ledger.js';
import { validationReceipt } from '../web/packet-receipts.js';
import { timestamp } from '../web/packet-validate.js';
import { studyScorecard } from '../web/forecast-studies.js';
import { syntheticStudyArchive,syntheticStudyPlan as plan } from '../examples/synthetic-study.mjs';
import { syntheticRevisionArchive } from '../examples/synthetic-revisions.mjs';
import { syntheticHandoffArchives } from '../examples/synthetic-handoff.mjs';

const ledger = await syntheticStudyArchive();
const time = hhmm=>'2026-08-20T'+hhmm+':00Z';
const at = hhmm=>Date.parse(time(hhmm));
const card = (l,hhmm,id=plan.id)=>studyScorecard(l,id,time(hhmm));
const seal = (l,change={},when=at('10:00'))=>appendEvent(l,{type:'seal-study',...plan,...change},when);
const prefix = (l,n)=>({...l,events:l.events.slice(0,n),head:l.events[n-1]?.hash ?? null});
const sha = value=>createHash('sha256').update(value).digest('hex');

test('stored plan freezes the denominator; as-of closure, withdrawal and re-resolution preserve earlier scorecards',async()=>{
  assert.deepEqual((await report(ledger,time('09:59'))).studies,[]);
  await assert.rejects(()=>card(ledger,'09:59'),/unknown at this cutoff/);
  const sealed=await card(ledger,'10:00');
  assert.equal(sealed.study.sealHash,ledger.events[2].hash);
  assert.deepEqual([sealed.summary.pending,sealed.summary.meanBrier],[2,null]);
  const partial=await card(ledger,'21:15');
  assert.deepEqual([partial.summary.expected,partial.summary.scored,partial.summary.unresolved,partial.summary.meanBrier],
    [2,1,1,null]);
  assert.equal(partial.summary.comparison,'awaiting_outcomes');
  const finished=await card(ledger,'22:00');
  assert.deepEqual(finished.rows.map(r=>r.id),plan.members);
  assert.deepEqual(finished.rows.map(r=>r.observedBrier),[0,2]);
  assert.equal(finished.summary.meanBrier,1);
  assert.equal(finished.summary.comparison,'above_uniform');
  const broad=(await report(ledger,time('22:00'))).cohorts.find(g=>g.horizon==='12h');
  assert.deepEqual([broad.total,broad.meanBrier],[3,2/3]);
  const reopened=await card(ledger,'23:00');
  assert.deepEqual([reopened.summary.status,reopened.summary.scored,reopened.summary.meanBrier],['incomplete',1,null]);
  const originalCapture=JSON.parse(ledger.events[6].command.capture);
  const corrected=JSON.stringify({...originalCapture,price:110});
  const next=await appendEvent(ledger,{type:'observe',id:'study-bull',horizon:'12h',capture:corrected},at('23:10'));
  assert.deepEqual(await card(next,'22:00'),finished);
  const newCard=await card(next,'23:10');
  assert.equal(newCard.summary.meanBrier,0);
  assert.equal(newCard.summary.comparison,'below_uniform');
  assert.equal(newCard.rows[1].observationId,sha(corrected));
});

test('calibration freezes the predicted frequencies at the seal and uses only the evaluated closing evidence',async()=>{
  const expected = [
    {forecastPercent:0,predictions:4,occurrences:1,observedPercent:25},
    {forecastPercent:100,predictions:2,occurrences:1,observedPercent:50},
  ];
  const withheld = expected.map(group=>({...group,occurrences:null,observedPercent:null}));
  const finished = (await card(ledger,'22:00')).calibration;
  assert.deepEqual(finished,{status:'complete',groups:expected});
  for (const when of ['10:00','21:15','23:00']) {
    assert.deepEqual((await card(ledger,when)).calibration,{status:'awaiting_outcomes',groups:withheld});
  }
  assert.deepEqual((await card(prefix(ledger,7),'22:00')).calibration,finished);
  const prior = prefix(ledger,6), observation = ledger.events[6].command;
  const capture = JSON.stringify({...JSON.parse(observation.capture),price:110});
  const conflict = await appendEvent(prior,{...observation,capture},at('22:00'));
  const inconsistent = await card(conflict,'22:00');
  assert.equal(inconsistent.summary.scored,2);
  assert.deepEqual(inconsistent.calibration,{status:'conflicting_prices',groups:withheld});
});

test('independent Brier oracle reproduces fractional weights and exact rational benchmark ties',async()=>{
  for(const [weights,prices] of [
    [[[100,0,0],[0,100,0],[0,0,100]],[90,100,90]],
    [[[18.37,51.12,30.51],[72.13,19.06,8.81],[41.12,44.67,14.21]],[90,100,110]],
  ]) {
    let l=emptyLedger();
    const packets=[],members=weights.map((_,i)=>'case-'+i);
    for(const [i,p] of weights.entries()){
      const packet=structuredClone(ledger.events[0].command.packet);
      packet.asset.symbol='SYN'+i;
      packet.horizons[0].scenarios.forEach((s,j)=>{s.probability=p[j];});
      const receipt=await validationReceipt(packet,at('09:30'));
      l=await appendEvent(l,{type:'register',id:members[i],packet,receipt},at('09:30')+i);
      packets.push(packet);
    }
    l=await seal(l,{members});
    let sum=0;
    for(const [i,price] of prices.entries()){
      const packet=packets[i], specs=packet.horizons[0].scenarios;
      const category=specs.findIndex(s=>s.lower<=price && (s.upper===null || price<s.upper));
      sum+=specs.reduce((n,s,j)=>n+(Math.round(100*s.probability)-(j===category?10000:0))**2,0);
      const capture=JSON.stringify({...JSON.parse(ledger.events[4].command.capture),price,symbol:packet.asset.symbol});
      l=await appendEvent(l,{type:'observe',id:members[i],horizon:'12h',capture},at('22:00')+i);
    }
    const evaluated=await card(l,'23:00'), s=evaluated.summary, denominator=members.length*100000000;
    const categoryAtPrice = new Map([[90,0],[100,1],[110,2]]);
    const predictions=weights.flatMap((row,i)=>row.map((pct,j)=>({pct,hit:j===categoryAtPrice.get(prices[i])})));
    for (const group of evaluated.calibration.groups) {
      const matches=predictions.filter(p=>p.pct===group.forecastPercent);
      const hits=matches.filter(p=>p.hit).length;
      assert.deepEqual([group.predictions,group.occurrences,group.observedPercent],[matches.length,hits,100*hits/matches.length]);
    }
    assert.equal(s.meanBrier,sum/denominator);
    assert.equal(s.comparison,3*sum===2*denominator ? 'equals_uniform' : 3*sum<2*denominator ? 'below_uniform':'above_uniform');
  }
});

test('reject hindsight, invalid or mixed membership and a forged but hash-consistent impossible seal',async()=>{
  const initial=prefix(ledger,2);
  for(const change of [{members:[]},{members:[...plan.members,plan.members[0]]},{members:['unknown']},
    {horizon:'unknown'},{question:' '},{id:'bad id'},{members:[...plan.members],extra:1}]){
    await assert.rejects(()=>seal(initial,change));
  }
  await assert.rejects(()=>seal(initial,{},at('21:00')),/strictly before/);
  await assert.rejects(()=>seal(prefix(ledger,3),{question:'Changed'}),/already sealed/);
  const revs=await syntheticRevisionArchive();
  const third=prefix(revs,3);
  await assert.rejects(()=>seal(third,{horizon:'7d',members:['demo-revision']},Date.parse(third.events[2].at)),/original/);
  const legacy=structuredClone(ledger.events[0].command), when=at('09:12');
  legacy.receipt=await validationReceipt(legacy.packet,when);
  const first={seq:1,at:new Date(when).toISOString(),previous:null,command:legacy};
  first.hash=sha(JSON.stringify([1,first.at,null,legacy]));
  const old={...emptyLedger(),events:[first],head:first.hash};
  assert.equal(await verifyLedger(old),true);
  await assert.rejects(()=>seal(old,{members:[legacy.id]}),/dated by the receipt/);
  const research=structuredClone(legacy.packet);
  research.kind='research'; research.asset.symbol='KIND';
  research.sources[0].url='https://www.iana.org/domains/reserved';
  research.sources[1].url='https://www.rfc-editor.org/rfc/rfc2606';
  const receipt=await validationReceipt(research,at('09:30'));
  const mixed=await appendEvent(initial,{type:'register',id:'kind',packet:research,receipt},at('09:31'));
  await assert.rejects(()=>seal(mixed,{members:[plan.members[0],'kind']}),/packet kind/);
  const forged=structuredClone(prefix(ledger,3)), e=forged.events[2];
  e.at=time('21:00').replace('Z','.000Z');
  e.hash=sha(JSON.stringify([e.seq,e.at,e.previous,e.command]));forged.head=e.hash;
  await assert.rejects(()=>verifyLedger(forged),/strictly before/);
  const comparison=await compareHandoff(initial,prefix(ledger,3));
  assert.match(comparison.incomingTail[0].detail,/study-bear, study-bull/);
});

test('the earliest selected absolute close controls admission, and a successor never replaces its enrolled root',async()=>{
  let l=prefix(ledger,1);
  const packet=structuredClone(ledger.events[1].command.packet);
  const plus=stamp=>new Date(Date.parse(stamp)+3600000).toISOString();
  packet.reference.capturedAt=plus(packet.reference.capturedAt);
  packet.horizons.forEach(h=>{h.endAt=plus(h.endAt);});
  packet.riskReview.reviewedAt=plus(packet.riskReview.reviewedAt);
  const receipt=await validationReceipt(packet,at('10:30'));
  l=await appendEvent(l,{type:'register',id:plan.members[1],packet,receipt},at('10:30'));
  await assert.rejects(()=>seal(l,{},at('21:00')),/strictly before/);
  const onTime=await seal(l,{},at('21:00')-1);
  const waiting=(await card(onTime,'21:01')).summary;
  assert.deepEqual([waiting.pending,waiting.unresolved,waiting.scored],[1,1,0]);

  const revised=await syntheticRevisionArchive();
  l=await seal(prefix(revised,1),{horizon:'24h',members:['demo-original']});
  for(const e of revised.events.slice(1)) l=await appendEvent(l,e.command,Date.parse(e.at));
  const result=await studyScorecard(l,plan.id,revised.events.at(-1).at);
  assert.deepEqual(result.rows.map(r=>r.id),['demo-original']);
  assert.equal(result.summary.expected,1);
  assert.equal(result.rows[0].observationId,sha(revised.events.at(-2).command.capture));
});

test('ordinary CLI seals a fresh prospective plan, refuses replacement and reproduces historical exports in a second database',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'desk-study-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const invoke=promisify(execFile);
  const cli=async (db,...args)=>(await invoke(process.execPath,['tools/forecast-register.mjs',join(dir,db),...args])).stdout;
  const file=async (name,value)=>{const path=join(dir,name);await writeFile(path,JSON.stringify(value));return path;};
  const now=Date.now(), delta=now-at('10:00');
  const packet=JSON.parse(JSON.stringify(ledger.events[0].command.packet,(_,v)=>typeof v==='string' && timestamp(v)!==null
    ? new Date(timestamp(v)+delta).toISOString():v));
  const receipt=await validationReceipt(packet,now);
  await cli('new','init');
  await cli('new','register','fresh',await file('packet',packet),await file('receipt',receipt));
  const livePlan={...plan,members:['fresh']}, path=await file('plan',livePlan);
  const attempts=await Promise.allSettled([cli('new','seal-study',path),cli('new','seal-study',path)]);
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(attempts.find(r=>r.status==='rejected').reason.code,2);
  assert.equal(JSON.parse(await cli('new','list-studies')).studies.length,1);
  assert.equal(JSON.parse(await cli('new','study-report',plan.id)).summary.pending,1);
  const before=await cli('new','backup');
  const badPlan=await file('bad-plan',{...livePlan,id:'other',ignored:'unexpected'});
  assert.deepEqual(Object.keys(JSON.parse(before).events.at(-1).command),Object.keys(ledger.events[2].command));
  await assert.rejects(()=>cli('new','seal-study',badPlan),{code:2});
  await assert.rejects(()=>cli('new','seal-study',path),{code:2});
  assert.equal(await cli('new','backup'),before);
  const backup=await file('fixture',ledger);
  await cli('audit','restore',backup);
  const raw=await cli('audit','backup');await writeFile(backup,raw);
  await cli('clean','restore',backup);
  for(const when of ['10:00','21:15','22:00','23:00']){
    assert.equal(await cli('audit','study-report',plan.id,time(when)),await cli('clean','study-report',plan.id,time(when)));
  }
  const ready=JSON.parse(await cli('audit','study-report',plan.id,time('22:00')));
  assert.equal(ready.calibration.groups[0].observedPercent,25);
  for(const cutoff of [time('09:59'),'2026-08-20T22:00:00']) {
    await assert.rejects(()=>cli('clean','study-report',plan.id,cutoff),{code:2});
  }
  assert.equal(await cli('clean','backup'),raw);
  const legacy=(await syntheticHandoffArchives()).continuation;
  await cli('legacy','restore',await file('legacy-archive',legacy));
  assert.deepEqual(JSON.parse(await cli('legacy','list-studies')).studies,[]);
  assert.equal(JSON.parse(await cli('legacy','verify-coverage','tests/fixtures/shared-target-coverage-v1.json')).verified,true);
});
