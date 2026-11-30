import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendEvent, emptyLedger, report, verifyLedger } from '../web/forecast-ledger.js';
import { validationReceipt } from '../web/packet-receipts.js';
import { syntheticRevisionArchive } from '../examples/synthetic-revisions.mjs';

const archive = await syntheticRevisionArchive();
const root = archive.events[0].command, child = archive.events[2].command;
const t = archive.events.map(e => Date.parse(e.at));
const iso = n => new Date(n).toISOString();
function prefix(n) {
  const events = archive.events.slice(0,n);
  return {format:archive.format,head:events.at(-1)?.hash ?? null,events};
}
async function snapshot(ledger,cutoff) {return report(ledger,iso(cutoff));}
async function revised(ledger,cmd,when,change) {
  const next = structuredClone(cmd);
  change(next.packet);
  next.receipt = await validationReceipt(next.packet,when);
  return appendEvent(ledger,next,when);
}
function oldRoot(command,when) {
  const e = {seq:1,at:iso(when),previous:null,command};
  e.hash = createHash('sha256').update(JSON.stringify([e.seq,e.at,e.previous,e.command])).digest('hex');
  return {...emptyLedger(),head:e.hash,events:[e]};
}

test('revision appears only on entry; predecessor evidence, review and cohort population persist independently',async()=>{
  const originalView = await snapshot(prefix(2),t[2]-1);
  assert.deepEqual(await snapshot(archive,t[2]-1),originalView);
  const rev = await snapshot(archive,t[2]);
  assert.equal(rev.forecasts[0].successorId,child.id);
  assert.deepEqual(rev.forecasts[0].history,originalView.forecasts[0].history);
  assert.deepEqual(rev.forecasts[0].reviews[0].snapshot,originalView.forecasts[0].reviews[0].snapshot);
  assert.equal(rev.forecasts[1].predecessorId,root.id);
  assert.equal(rev.forecasts[1].rootId,root.id);
  assert.equal(rev.forecasts[1].successorId,null);
  assert.deepEqual(rev.forecasts[1].reviews,[]);
  assert.deepEqual(rev.followUps.map(x=>x.id),[root.id]);
  assert.ok(rev.cohorts.every(c=>c.total===1));
  const [edge] = rev.revisions;
  assert.equal(edge.predecessorRegisteredAt,archive.events[0].at);
  assert.equal(edge.registeredAt,archive.events[2].at);
  assert.equal(edge.reason,child.reason);
  assert.equal(edge.horizons[0].state,'awaiting_scores');
  assert.deepEqual(edge.horizons[0].probabilityDeltaPoints,[-5,5,0]);
});

test('compare the same absolute target across different labels; same labels with different targets cannot compare',async()=>{
  const knownParent = await snapshot(archive,t[4]-1), completed = await snapshot(archive,t[4]);
  const prior = knownParent.revisions[0].horizons[0];
  assert.equal(prior.predecessorState,'scored');
  assert.equal(prior.successorState,'observation_unavailable');
  assert.equal(prior.brierDelta,null);
  const h = completed.revisions[0].horizons[0];
  assert.deepEqual([h.predecessorHorizon,h.successorHorizon],['24h','12h']);
  assert.equal(h.predecessorEndAt,h.successorEndAt);
  assert.equal(h.state,'comparable');assert.ok(Math.abs(h.brierDelta + 0.08) < 1e-12);
  for(const row of completed.revisions[0].horizons.slice(1)){
    assert.equal(row.state,'target_mismatch');
    assert.notEqual(row.predecessorEndAt,row.successorEndAt);
    assert.equal(row.brierDelta,null);assert.equal(row.probabilityDeltaPoints,null);
  }
  const observed = completed.forecasts.map(f => f.horizons.find(row=>row.state==='scored'));
  assert.notEqual(observed[0].captureSha256,observed[1].captureSha256);
  const without = await appendEvent(archive,{type:'withdraw',id:child.id,horizon:'12h',
    observationId:observed[1].captureSha256,reason:'Incorrect source.'},t[4]+1000);
  assert.deepEqual(await snapshot(without,t[4]),completed);
  const after = await snapshot(without,t[4]+1000);
  assert.equal(after.revisions[0].horizons[0].brierDelta,null);
  assert.deepEqual(after.forecasts[0].horizons,completed.forecasts[0].horizons);
});
test('differing realized prices, disputed evidence and changed ranges withhold numeric score deltas',async()=>{
  const last = structuredClone(archive.events[4].command);
  const c = JSON.parse(last.capture); c.price = 101; last.capture = JSON.stringify(c);
  let l = await appendEvent(prefix(4),last,t[4]);
  assert.equal((await snapshot(l,t[4])).revisions[0].horizons[0].state,'outcome_mismatch');
  l = await appendEvent(l,archive.events[4].command,t[4]+1);
  assert.equal((await snapshot(l,t[4]+1)).revisions[0].horizons[0].successorState,'disputed');
  const changed = await revised(prefix(2),child,t[2],p => {
    p.horizons[0].scenarios[0].upper=91; p.horizons[0].scenarios[1].lower=91;
  });
  const row = (await snapshot(changed,t[2])).revisions[0].horizons[0];
  assert.equal(row.state,'range_mismatch'); assert.equal(row.probabilityDeltaPoints,null);
  const afterEnd = await appendEvent(prefix(2),child,t[4]);
  const late = (await snapshot(afterEnd,t[4])).revisions[0].horizons[0];
  assert.equal(late.state,'late_registration');assert.equal(late.probabilityDeltaPoints,null);
});
test('chain tips, boundary times, original digests and identity reject forks, cycles, dead horizons and backdating',async()=>{
  await assert.rejects(()=>appendEvent(archive,{...child,id:'fork'},t[4]+1));
  await assert.rejects(()=>appendEvent(prefix(2),{...child,predecessorId:child.id},t[2]),/chain tip/);
  await assert.rejects(()=>appendEvent(prefix(2),{...child,id:root.id},t[2]),/already/);
  await assert.rejects(()=>appendEvent(prefix(2),child,t[2]+8*86400000),/open/);
  await assert.rejects(()=>appendEvent(prefix(2),{...child,reason:' '},t[2]),/reason/);
  for(const [k,v] of [['symbol','OTHER'],['venue','Another venue'],['quoteCurrency','OTHER']]){
    await assert.rejects(()=>revised(prefix(2),child,t[2],p=>{p.asset[k]=v;}),/identity/);
  }
  const backRef = {...child,id:'rev-2',predecessorId:child.id,packet:{...root.packet,preparedBy:'New alias'}};
  backRef.receipt = await validationReceipt(backRef.packet,t[2]+5);
  await assert.rejects(()=>appendEvent(prefix(3),backRef,t[2]+5),/non-regressing/);
  const second = await revised(prefix(3),{...child,id:'rev-2',predecessorId:child.id},t[2]+20,p=>{p.thesis+=' New scenario.';});
  const report2 = await snapshot(second,t[2]+20);
  assert.deepEqual(report2.forecasts.map(f=>f.rootId),[root.id,root.id,root.id]);
  assert.deepEqual(report2.revisions.map(r=>r.predecessorId),[root.id,child.id]);
  assert.equal(await verifyLedger(JSON.parse(JSON.stringify(second))),true);
});
test('editor clock skew cannot provide a prospective research registration; old roots retain auditable history',async()=>{
  const skewedTime = Date.parse(root.packet.riskReview.reviewedAt)-120000;
  const receipt = await validationReceipt(root.packet,skewedTime);
  assert.equal(receipt.chartEligible,true);
  const registration = {...root,receipt};
  await assert.rejects(()=>appendEvent(emptyLedger(),registration,skewedTime),/dated by the receipt/);
  const old = oldRoot(registration,skewedTime);
  assert.equal(await verifyLedger(old),true);
  const after = await appendEvent(old,child,t[2]);
  const row = (await snapshot(after,t[2])).revisions[0].horizons[0];
  assert.equal(row.state,'input_time_mismatch'); assert.equal(row.probabilityDeltaPoints,null);
  const revision = structuredClone(child);
  revision.packet.riskReview.reviewedAt=iso(t[2]+120000);
  revision.receipt=await validationReceipt(revision.packet,t[2]);
  assert.equal(revision.receipt.chartEligible,true);
  await assert.rejects(()=>appendEvent(prefix(2),revision,t[2]),/dated by the receipt/);
});
test('SQLite CLI arbitrates competing successors and reproduces historical and current reports after restart',async tcase=>{
  const dir = await mkdtemp(join(tmpdir(),'revisions-'));
  tcase.after(()=>rm(dir,{recursive:true,force:true}));
  const db = join(dir,'study.db'), restored = join(dir,'restored.db'), file = join(dir,'fixture.json');
  const script = 'tools/forecast-register.mjs';
  const run = (db,...args)=>spawnSync(process.execPath,[script,db,...args],{encoding:'utf8'});
  const ok = r=>{assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
  await writeFile(file,JSON.stringify(archive));ok(run(db,'restore',file));
  assert.equal(ok(run(db,'revisions',iso(t[2]-1))).revisions.length,0);
  const frozenView = ok(run(db,'revisions',iso(t[4]))).revisions;
  let rows = ok(run(db,'revisions')).revisions;
  assert.equal(rows[0].horizons[0].state,'comparable');
  const successor = structuredClone(child.packet);
  const now = Date.now(), old = Date.parse(successor.reference.capturedAt);
  successor.reference.capturedAt = iso(now-3600000);successor.riskReview.reviewedAt = iso(now-3500000);
  successor.horizons.forEach(h=>{h.endAt=iso(Date.parse(h.endAt)-old+now-3600000);});
  const p = join(dir,'packet.json'),r = join(dir,'receipt.json');
  await writeFile(p,JSON.stringify(successor));await writeFile(r,JSON.stringify(await validationReceipt(successor,now)));
  const other = {...successor,thesis:successor.thesis+' Another alternative.'};
  const op = join(dir,'other.json'),or = join(dir,'other-receipt.json');
  await writeFile(op,JSON.stringify(other));await writeFile(or,JSON.stringify(await validationReceipt(other,now)));
  const submit = (id,packet,receipt)=>new Promise((resolve,reject)=>{
    const proc=spawn(process.execPath,[script,db,'supersede',child.id,id,packet,receipt,'Updated local assessment.']);
    proc.on('error',reject);proc.on('close',resolve);
  });
  assert.deepEqual((await Promise.all([submit('a',p,r),submit('b',op,or)])).sort(),[0,2]);
  rows=ok(run(db,'revisions')).revisions;
  assert.equal(rows.length,2);assert.equal(rows[1].predecessorId,child.id);
  assert.deepEqual(ok(run(db,'revisions',iso(t[4]))).revisions,frozenView);
  const backup = run(db,'backup').stdout;await writeFile(file,backup);ok(run(restored,'restore',file));
  assert.equal(run(restored,'backup').stdout,backup);
  assert.deepEqual(ok(run(restored,'revisions')).revisions,rows);
});
