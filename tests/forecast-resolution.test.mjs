import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { appendEvent, verifyLedger, compareHandoff } from '../web/forecast-ledger.js';
import { coverageAudit } from '../web/forecast-coverage.js';
import { resolutionReport, sourceAudit } from '../web/forecast-sources.js';
import { studyScorecard } from '../web/forecast-studies.js';
import { syntheticResolutionArchive,syntheticResolutionPlan as plan } from '../examples/synthetic-resolution.mjs';

const ledger = await syntheticResolutionArchive();
const original = JSON.parse(await readFile(new URL('../examples/synthetic-register.json',import.meta.url)));
const id = 'demo-aug20', horizon = '12h';
const when = time=>'2026-08-20T'+time+'Z';
const at = time=>Date.parse(when(time));
const decision = (l,time)=>resolutionReport(l,id,horizon,when(time));
const prefix = n=>({...ledger,events:ledger.events.slice(0,n),head:ledger.events[n-1]?.hash ?? null});
const sha = text=>createHash('sha256').update(text).digest('hex');
const primary = ledger.events[3].command;
const worksheet = JSON.parse(primary.capture);
const observe = (l,price,sourceUrl,when,variant={})=>appendEvent(l,{type:'observe',id,horizon,
  capture:JSON.stringify({...worksheet,price,sourceUrl,...variant})},at(when));
const withdraw = (l,observationId,when)=>appendEvent(l,{type:'withdraw',id,horizon,observationId,reason:'Fixture retraction.'},at(when));

test('a timely reserve waits for the primary; a deadline receipt misses the window and retained bytes flag the selected source',async()=>{
  const pre = await decision(ledger,'09:59:59');
  assert.equal(pre.resolution,null);
  assert.equal((await decision(ledger,'10:00:00')).resolution.status,'before_target');
  for (const time of ['21:00:00','21:02:00','21:06:00','21:09:59.999']) {
    const result = await decision(ledger,time);
    assert.deepEqual([result.state,result.resolution.status,result.brier,result.captureSha256],['resolution_pending','collecting',null,null]);
  }
  const closed = await decision(ledger,'21:10:00');
  assert.equal(closed.planHash,ledger.events[1].hash);
  assert.deepEqual([closed.state,closed.observedPrice,closed.resolution.tier,closed.resolution.selectedId],['scored',94,'primary',sha(primary.capture)]);
  assert.deepEqual(closed.resolution.candidates.map(c=>c.disposition),['eligible','eligible','late']);
  assert.deepEqual([closed.selectedSourceReadback.status,closed.selectedSourceReadback.needsReview,closed.selectedSourceReadback.matches],
    ['mismatch',true,[{row:1,price:95}]]);
  const fallback = await decision(ledger,'22:00:00');
  assert.deepEqual([fallback.state,fallback.observedPrice,fallback.resolution.tier,fallback.selectedSourceReadback.status],['scored',106,'reserve','unsupported_artifact']);
  const resolved = await sourceAudit(ledger,when('22:00:00'));
  assert.deepEqual(resolved.rows.filter(r=>r.scoredSource).map(r=>r.observationId),[fallback.captureSha256]);
  assert.equal((await decision(prefix(5),'21:10:00')).head,closed.head);
  assert.deepEqual(await decision(prefix(5),'21:10:00'),closed);
});

test('a conflicting preferred tier withholds the score; equal-price, same-time receipts keep event order across withdrawal',async()=>{
  const first = prefix(4);
  let l = await observe(first,94,plan.primaryUrl,'21:06:00',{capturedAt:when('21:03:00')});
  const second = sha(l.events.at(-1).command.capture);
  l = await observe(l,110,plan.primaryUrl,'21:08:00');
  const opposing = sha(l.events.at(-1).command.capture);
  const conflicted = await decision(l,'21:10:00');
  assert.deepEqual([conflicted.state,conflicted.resolution.tier,conflicted.captureSha256],['disputed','primary',null]);
  await assert.rejects(()=>appendEvent(l,{type:'adjudicate',id,horizon,observationId:second,reason:'Prefer this worksheet.'},at('21:11:00')),/resolution plan/);
  l = await withdraw(l,opposing,'21:12:00');
  assert.equal((await decision(l,'21:12:00')).captureSha256,sha(primary.capture));
  l = await withdraw(l,sha(primary.capture),'21:13:00');
  assert.equal((await decision(l,'21:13:00')).captureSha256,second);
  l = await withdraw(l,second,'21:14:00');
  assert.equal((await decision(l,'21:14:00')).resolution.tier,'reserve');
  assert.deepEqual(await decision(l,'21:10:00'),conflicted);
});

test('full literal source identity and register custody determine membership, including offset boundaries',async()=>{
  const url='https://EXAMPLE.com/print?desk=one&edition=close#row';
  const command={...ledger.events[1].command,primaryUrl:url,reserveUrl:null,deadline:'2026-08-20T17:10:00-04:00'};
  let l=await appendEvent(prefix(1),command,at('20:59:59.999'));
  const foreign=[url.toLowerCase(),url.replace('one&edition=close','one'),url.replace('#row','#other'),
    url.replace('desk=one&edition=close','edition=close&desk=one')];
  for (const source of foreign) l=await observe(l,94,source,'21:09:00');
  l=await observe(l,106,url,'21:10:00');
  const missed=await decision(l,'21:10:00');
  assert.deepEqual([missed.state,missed.resolution.status,missed.resolution.tier,missed.brier],['observation_unavailable','no_eligible_source',null,null]);
  assert.deepEqual(missed.resolution.candidates.map(c=>c.disposition),['unlisted','unlisted','unlisted','unlisted','late']);
  assert.equal(missed.resolution.deadline,plan.deadline);
  const early=await observe(await appendEvent(prefix(1),command,at('10:00:00')),106,url,'21:09:59.999');
  assert.equal((await decision(early,'21:10:00')).observedPrice,106);
});

test('plans must be prospective and immutable; a rehashed illegal event fails restoration and earlier queries',async()=>{
  const command=ledger.events[1].command;
  const start=prefix(1);
  await assert.rejects(()=>appendEvent(start,command,at('21:00:00')),/strictly before/);
  await assert.rejects(()=>appendEvent(prefix(2),command,at('10:01:00')),/already has/);
  for (const change of [{definition:'  '},{primaryUrl:'http://example.com/q'},{reserveUrl:plan.primaryUrl},
    {reserveUrl:3},{deadline:when('21:00:00')},{deadline:'2026-08-20 22:00'},{extra:0}]) {
    await assert.rejects(()=>appendEvent(start,{...command,...change},at('10:00:00')));
  }
  const invalid=structuredClone(prefix(2)), event=invalid.events.at(-1);
  event.at=new Date(at('21:00:00')).toISOString();event.hash=sha(JSON.stringify([event.seq,event.at,event.previous,event.command]));
  invalid.head=event.hash;
  await assert.rejects(()=>verifyLedger(invalid),/strictly before/);
  await assert.rejects(()=>decision(invalid,'10:00:00'),/strictly before/);
  assert.match((await compareHandoff(start,prefix(2))).incomingTail[0].detail,/fictional-capture-2/);
  assert.equal((await resolutionReport(ledger,id,'24h',when('22:00:00'))).resolution,null);
  const old=await resolutionReport(original,id,horizon,when('22:00:00'));
  assert.deepEqual([old.state,old.planHash,old.resolution],['disputed',null,null]);
  const manual=await appendEvent(original,{type:'adjudicate',id,horizon,observationId:sha(primary.capture),reason:'Legacy manual choice.'},at('22:00:00'));
  assert.equal((await decision(manual,'22:00:00')).observedPrice,94);
});

test('the same selection flows to the sealed study and coverage; a disputed tier leaves it unresolved',async()=>{
  let l=await appendEvent(prefix(2),{type:'seal-study',id:'source-study',question:'What did the chosen worksheet say?',horizon,members:[id]},at('10:01:00'));
  for (const event of ledger.events.slice(2,4)) l=await appendEvent(l,event.command,Date.parse(event.at));
  const study=when=>studyScorecard(l,'source-study',when);
  assert.equal((await study(when('21:09:00'))).summary.meanBrier,null);
  const result=await decision(l,'21:10:00');
  const card=await study(when('21:10:00'));
  assert.deepEqual([card.summary.meanBrier,card.rows[0].observationId],[Math.round(result.brier*1e8)/1e8,result.captureSha256]);
  const coverage=await coverageAudit(l,when('21:10:00'));
  assert.equal(coverage.cases.find(c=>c.id===id && c.horizon===horizon).observedBrier,card.summary.meanBrier);
  l=await observe(l,106,plan.primaryUrl,'21:09:59');
  assert.equal((await study(when('21:10:00'))).summary.meanBrier,null);
});

test('SQLite serializes competing prospective plans and reproduces each historical report after recovery',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'resolution-'));
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const run=promisify(execFile);
  const cli=async (db,...args)=>(await run(process.execPath,['tools/forecast-register.mjs',join(dir,db),...args])).stdout;
  const file=async (name,value)=>{const path=join(dir,name);await writeFile(path,JSON.stringify(value));return path;};
  const fresh=JSON.parse((await run(process.execPath,['examples/synthetic-study.mjs','open-register'])).stdout);
  await cli('open','restore',await file('open.json',fresh));
  const f=fresh.events[0].command;
  const target=Date.parse(f.packet.horizons.find(h=>h.id===horizon).endAt);
  const openPlan={...plan,deadline:new Date(target+600000).toISOString()};
  const paths=await Promise.all([file('one',openPlan),file('two',{...openPlan,definition:'Competing immutable plan.'})]);
  const attempts=await Promise.allSettled(paths.map(path=>cli('open','plan-resolution',f.id,horizon,path)));
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(attempts.find(r=>r.status==='rejected').reason.code,2);
  assert.equal(JSON.parse(await cli('open','resolution-report',f.id,horizon)).resolution.status,'before_target');
  const raw=await cli('open','backup');
  const bad=await file('bad',{...openPlan,allowLate:true});
  await assert.rejects(()=>cli('open','plan-resolution',f.id,horizon,bad),{code:2});
  assert.equal(await cli('open','backup'),raw);
  const fixture=await file('fixture',ledger);
  await cli('a','restore',fixture);
  const backup=await cli('a','backup');await writeFile(fixture,backup);
  await cli('b','restore',fixture);
  for (const time of ['09:59:59','10:00:00','21:02:00','21:09:59.999','21:10:00','22:00:00']) {
    assert.equal(await cli('b','resolution-report',id,horizon,when(time)),await cli('a','resolution-report',id,horizon,when(time)));
  }
  assert.equal(await cli('b','backup'),backup);
  await cli('old','restore',await file('original',original));
  assert.deepEqual(JSON.parse(await cli('old','backup')),original);
  assert.equal(JSON.parse(await cli('old','resolution-report',id,horizon)).state,'disputed');
  assert.equal(JSON.parse(await cli('old','report')).forecasts[0].horizons.some(h=>Object.hasOwn(h,'resolution')),false);
});
