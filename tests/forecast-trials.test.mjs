import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtemp,rm,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { appendEvent,emptyLedger,report,compareHandoff,verifyLedger } from '../web/forecast-ledger.js';
import { trialScorecard } from '../web/forecast-studies.js';
import { resolutionReport } from '../web/forecast-sources.js';
import { validationReceipt } from '../web/packet-receipts.js';
import { syntheticResolutionArchive } from '../examples/synthetic-resolution.mjs';
import { syntheticTrialArchive,syntheticTrialPlan as plan } from '../examples/synthetic-trial.mjs';
import { syntheticRevisionArchive } from '../examples/synthetic-revisions.mjs';

const fixture = await syntheticTrialArchive();
const time = hm=>'2026-08-20T'+hm+':00Z', at = hm=>Date.parse(time(hm));
const prefix = (l,n)=>({...l,events:l.events.slice(0,n),head:l.events[n-1]?.hash ?? null});
const card = (l,hm,id=plan.id)=>trialScorecard(l,id,time(hm));
const seal = (l,change={},stamp=at('10:00'))=>appendEvent(l,{type:'seal-trial',...plan,...change},stamp);
const sha = text=>createHash('sha256').update(text).digest('hex');

test('different closes with two perfect scores have no ranking; correction and withdrawal replay at custody time',async()=>{
  await assert.rejects(()=>card(fixture,'09:59'),/unknown/);
  assert.equal((await report(fixture,time('09:59'))).trials,undefined);
  const sealed=await card(fixture,'10:00');
  assert.deepEqual(sealed.trial.pairs,plan.pairs);
  assert.equal(sealed.trial.sealHash,fixture.events[2].hash);
  assert.equal(sealed.rows[0].status,'awaiting_scores');
  const different=await card(fixture,'21:15'), row=different.rows[0];
  assert.deepEqual([row.reference.observedBrier,row.challenger.observedBrier,row.status,row.deltaBrier],[0,0,'price_mismatch',null]);
  assert.equal(different.summary.comparison,'awaiting_pairs');
  assert.equal(different.summary.meanDeltaBrier,null);
  const settled=await card(fixture,'22:00');
  assert.deepEqual(settled.summary,{expected:1,comparable:1,status:'complete',meanDeltaBrier:2,comparison:'reference_lower'});
  assert.equal(settled.rows[0].reference.outcome,'Bear');
  assert.equal(settled.rows[0].challenger.observationId,sha(fixture.events[6].command.capture));
  const reopened=await card(fixture,'23:00');
  assert.deepEqual([reopened.rows[0].challenger.state,reopened.summary.comparable,reopened.summary.meanDeltaBrier],['observation_unavailable',0,null]);
  assert.deepEqual(different,await card(prefix(fixture,5),'21:15'));
  assert.deepEqual(settled,await card(prefix(fixture,7),'22:00'));
});

const template=fixture.events[0].command.packet;
async function register(l,id,symbol,probabilities,customize=()=>{}) {
  const packet=structuredClone(template);
  packet.asset.symbol=symbol;
  packet.horizons[0].scenarios.forEach((s,i)=>{s.probability=probabilities[i];});
  customize(packet);
  const receipt=await validationReceipt(packet,at('09:31'));
  return appendEvent(l,{type:'register',id,packet,receipt},at('09:31'));
}
function observed(l,id,symbol,price,hm) {
  const capture=JSON.stringify({...JSON.parse(fixture.events[3].command.capture),symbol,price,sourceUrl:'https://example.com/paired/'+id});
  return appendEvent(l,{type:'observe',id,horizon:'12h',capture},at(hm));
}

test('independent sum of squared errors matches two weighted-role differences; one same-bin mismatched close withholds the whole mean',async()=>{
  const p=[[61.12,20.03,18.85],[14.29,60.36,25.35],[20,35,45],[40,50,10]];
  let l=emptyLedger();
  const declared=[{reference:'r1',challenger:'c1'},{reference:'r2',challenger:'c2'}];
  for (const [i,id] of ['r1','c1','r2','c2'].entries()) l=await register(l,id,i<2?'A':'B',p[i]);
  l=await seal(l,{pairs:declared});
  for (const [id,symbol,price] of [['r1','A',94],['c1','A',94],['r2','B',108]]) l=await observed(l,id,symbol,price,'21:10');
  const partial=await card(l,'21:10');
  assert.deepEqual([partial.summary.comparable,partial.summary.meanDeltaBrier],[1,null]);
  const complete=await observed(l,'c2','B',108,'21:11');
  const result=await card(complete,'21:11');
  const loss=(probs,category)=>probs.reduce((sum,v,i)=>sum+(v/100-Number(i===category))**2,0);
  const differences=[loss(p[1],1)-loss(p[0],1),loss(p[3],2)-loss(p[2],2)];
  for (const [i,r] of result.rows.entries()) assert.ok(Math.abs(r.deltaBrier-differences[i])<1e-12);
  const independent=(differences[0]+differences[1])/2;
  assert.ok(Math.abs(result.summary.meanDeltaBrier-independent)<1e-12);
  assert.equal(result.summary.comparison,independent<0?'challenger_lower':'reference_lower');
  const off=await card(await observed(l,'c2','B',109,'21:11'),'21:11');
  assert.deepEqual([off.rows[1].reference.outcome,off.rows[1].challenger.outcome,off.rows[1].status,
    off.summary.comparable,off.summary.meanDeltaBrier],['Bull','Bull','price_mismatch',1,null]);
});

test('equal losses retain an exact tie and equivalent timezone representations denote one target',async()=>{
  let l=emptyLedger();
  l=await register(l,'r','Z',[10,60,30]);
  l=await register(l,'c','Z',[30,60,10],p=>{p.horizons[0].endAt='2026-08-20T17:00:00-04:00';});
  l=await seal(l,{pairs:[{reference:'r',challenger:'c'}]});
  l=await observed(l,'r','Z',100,'21:05');
  l=await observed(l,'c','Z',100,'21:06');
  const r=await card(l,'21:06');
  assert.deepEqual([r.summary.meanDeltaBrier,r.summary.comparison],[0,'equal']);
});

test('trial admission excludes duplicate targets and roles, incompatible price partitions, successors and targets at close',async()=>{
  const base=prefix(fixture,2);
  await assert.rejects(()=>seal(base,{},at('21:00')),/strictly before/);
  await assert.rejects(()=>seal(prefix(fixture,3)),/already sealed/);
  for (const pairs of [[],[{reference:'demo-bear',challenger:'demo-bear'}],[...plan.pairs,...plan.pairs],
    [{reference:'missing',challenger:'demo-bull'}],[{...plan.pairs[0],surprise:true}]]) await assert.rejects(()=>seal(base,{pairs}));
  let l=await register(base,'third','DEMO',[10,20,70]);
  l=await register(l,'fourth','DEMO',[20,30,50]);
  await assert.rejects(()=>seal(l,{pairs:[...plan.pairs,{reference:'third',challenger:'fourth'}]}),/only once/);
  for (const [id,change] of [['venue',p=>{p.asset.venue='Alternate venue';}],['currency',p=>{p.asset.quoteCurrency='EUR';}],
    ['ranges',p=>{p.horizons[0].scenarios[0].upper=93;p.horizons[0].scenarios[1].lower=93;}]]) {
    const other=await register(base,id,'DEMO',[31,35,34],change);
    await assert.rejects(()=>seal(other,{pairs:[{reference:'demo-bear',challenger:id}]}),/Pair the same/);
  }
  const chain=await syntheticRevisionArchive();
  const child=chain.events.find(e=>e.command.type==='supersede');
  await assert.rejects(()=>seal(prefix(chain,child.seq),{horizon:'24h',pairs:[{reference:child.command.predecessorId,challenger:child.command.id}]},Date.parse(child.at)),/original/);
  const forged=structuredClone(prefix(fixture,3)),event=forged.events.at(-1);
  event.at=new Date(at('21:00')).toISOString();
  event.hash=sha(JSON.stringify([event.seq,event.at,event.previous,event.command]));forged.head=event.hash;
  await assert.rejects(()=>verifyLedger(forged),/strictly before/);
  await assert.rejects(()=>card(forged,'09:59'),/strictly before/);
  assert.match((await compareHandoff(base,prefix(fixture,3))).incomingTail[0].detail,/demo-bear \(reference\)/);
});

test('a planned source can disagree with its retained file while both forecasts score the same worksheet price',async()=>{
  const previous=await syntheticResolutionArchive();
  const resolution=previous.events[1].command;
  let l=await appendEvent(prefix(fixture,3),{...resolution,id:plan.pairs[0].reference},at('10:01'));
  const timely=previous.events[3].command;
  l=await appendEvent(l,{...timely,id:plan.pairs[0].reference},at('21:06'));
  l=await appendEvent(l,{type:'observe',id:plan.pairs[0].challenger,horizon:'12h',capture:timely.capture},at('21:06'));
  const collecting=await card(l,'21:09');
  assert.deepEqual([collecting.rows[0].reference.state,collecting.summary.meanDeltaBrier],['resolution_pending',null]);
  const concordant=await card(l,'21:10');
  assert.equal(concordant.summary.comparison,'equal');
  const evidence=await resolutionReport(l,plan.pairs[0].reference,'12h',time('21:10'));
  assert.equal(evidence.selectedSourceReadback.needsReview,true);
  assert.equal(evidence.captureSha256,concordant.rows[0].reference.observationId);
});

test('SQLite seals one of two competing plans, handles a stale replay, and recovers every historical card in a clean database',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'paired-trial-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const run=promisify(execFile);
  const cli=async (db,...args)=>(await run(process.execPath,['tools/forecast-register.mjs',join(dir,db),...args])).stdout;
  const file=async (name,value)=>{const path=join(dir,name);await writeFile(path,JSON.stringify(value));return path;};
  const fresh=JSON.parse((await run(process.execPath,['examples/synthetic-trial.mjs','open-register'])).stdout);
  await cli('open','restore',await file('open.json',fresh));
  const p=plan;
  const paths=await Promise.all([file('one',p),file('two',{...p,question:'Different question?'})]);
  const attempts=await Promise.allSettled(paths.map(f=>cli('open','seal-trial',f)));
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(attempts.find(r=>r.status==='rejected').reason.code,2);
  assert.equal(JSON.parse(await cli('open','list-trials')).trials.length,1);
  const before=await cli('open','backup');
  await assert.rejects(()=>cli('open','seal-trial',paths[0]),{code:2});
  const bad=await file('bad',{...p,unknown:true});
  await assert.rejects(()=>cli('open','seal-trial',bad),{code:2});
  assert.equal(await cli('open','backup'),before);
  const backup=await file('fixture',fixture);
  await cli('a','restore',backup);
  const raw=await cli('a','backup');await writeFile(backup,raw);
  await cli('b','restore',backup);
  for (const hm of ['10:00','21:05','21:15','21:50','22:00','23:00']) {
    assert.equal(await cli('a','trial-report',plan.id,time(hm)),await cli('b','trial-report',plan.id,time(hm)));
  }
  assert.equal(await cli('b','backup'),raw);
  const old=await syntheticResolutionArchive();
  await cli('prior','restore',await file('prior.json',old));
  assert.deepEqual(JSON.parse(await cli('prior','list-trials')).trials,[]);
  assert.deepEqual(JSON.parse(await cli('prior','resolution-report','demo-aug20','12h',time('22:00'))),
    await resolutionReport(old,'demo-aug20','12h',time('22:00')));
});
