import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendEvent, report, verifyLedger } from '../web/forecast-ledger.js';
import { validationReceipt } from '../web/packet-receipts.js';

const legacy = JSON.parse(await readFile(new URL('../examples/synthetic-register.json',import.meta.url)));
const id = legacy.events[0].command.id;
const first = Date.parse('2026-08-21T12:00:00Z');
const iso = n => new Date(n).toISOString();
const sha = value => createHash('sha256').update(value).digest('hex');
const captureId = sha(legacy.events[1].command.capture);
const review = {type:'review',id,reviewer:'Synthetic reviewer',lesson:'The source entries disagree.',followUp:'Check source labels.'};
const assign = {type:'assign',id,reviewSeq:4,actor:'Alias A',owner:'Alias B',dueAt:iso(first+800),note:'Compare the two records.'};
const close = {type:'close',id,reviewSeq:4,actor:'Alias B',note:'Compared the original source.',horizon:'12h',observationId:captureId};
const reopen = {type:'reopen',id,reviewSeq:4,actor:'Alias A',note:'Closing evidence no longer active.'};
const originalReview = () => appendEvent(legacy,review,first);
const audit = (ledger,now) => report(ledger,iso(now));
const queue = async (ledger,now) => (await audit(ledger,now)).followUps;

test('old review becomes an open action without changing its history or scores', async () => {
  const ledger = await originalReview();
  const archived = JSON.stringify(ledger);
  const v = await audit(ledger,first);
  assert.deepEqual(await queue(ledger,first-1),[]);
  assert.deepEqual(v.followUps,[{id,reviewSeq:4,followUp:review.followUp,reviewer:review.reviewer,state:'open',
    owner:null,dueAt:null,log:[],overdue:false,needsReview:false}]);
  assert.equal(v.forecasts[0].reviews[0].reviewSeq,4);
  assert.deepEqual(v.forecasts[0].reviews[0].snapshot,v.forecasts[0].horizons);
  assert.equal(JSON.stringify(ledger),archived);
});

test('assignment, deadline, closure, later withdrawal, reopening and reassignment replay by exact cutoff', async () => {
  const original = await originalReview();
  let ledger = await appendEvent(original,assign,first+1);
  const unchanged = (await audit(ledger,first+1)).forecasts[0].reviews[0];
  assert.equal(unchanged.stale,false);
  assert.equal(unchanged.task.state,'assigned');
  assert.equal((await queue(ledger,first+799))[0].overdue,false);
  assert.equal((await queue(ledger,first+800))[0].overdue,true);
  ledger = await appendEvent(ledger,close,first+900);
  const whenClosed = await queue(ledger,first+901);
  assert.equal(whenClosed[0].state,'closed');
  assert.equal(whenClosed[0].overdue,false);
  ledger = await appendEvent(ledger,{type:'withdraw',id,horizon:'12h',observationId:captureId,reason:'Cross-check failed.'},first+910);
  assert.equal((await queue(ledger,first+910))[0].needsReview,true);
  assert.deepEqual(await queue(ledger,first+901),whenClosed);
  ledger = await appendEvent(ledger,reopen,first+920);
  const reopened = (await queue(ledger,first+920))[0];
  assert.equal(reopened.state,'assigned');
  assert.equal(reopened.owner,'Alias B');
  assert.equal(reopened.overdue,true);
  assert.equal(reopened.needsReview,false);
  ledger = await appendEvent(ledger,{...assign,owner:'Alias C',dueAt:iso(first+2000)},first+930);
  assert.equal((await queue(ledger,first+930))[0].overdue,false);
  assert.deepEqual((await queue(ledger,first+930))[0].log.map(e=>e.type),['assign','close','reopen','assign']);
  assert.deepEqual(await queue(ledger,first),await queue(original,first));
});

test('identical reviews in the same millisecond keep independent identities and a future observation cannot justify earlier closure',async()=>{
  let ledger = await appendEvent(await originalReview(),review,first);
  const both = await queue(ledger,first);
  assert.deepEqual(both.map(r=>r.reviewSeq),[4,5]);
  ledger = await appendEvent(ledger,{...close,reviewSeq:5},first+1);
  assert.deepEqual((await queue(ledger,first+1)).map(r=>[r.reviewSeq,r.state]),[[4,'open'],[5,'closed']]);
  const laterCapture = JSON.parse(legacy.events[1].command.capture);
  laterCapture.sourceUrl = 'https://example.com/another-fixture';
  const text = JSON.stringify(laterCapture);
  await assert.rejects(()=>appendEvent(ledger,{...close,observationId:sha(text)},first+2),/active/);
  ledger = await appendEvent(ledger,{type:'observe',id,horizon:'12h',capture:text},first+3);
  ledger = await appendEvent(ledger,{type:'withdraw',id,horizon:'12h',observationId:sha(text),reason:'Source withdrawn.'},first+4);
  await assert.rejects(()=>appendEvent(ledger,{...close,observationId:sha(text)},first+5),/active/);
  assert.deepEqual(await queue(ledger,first),both);
});

test('maturity can change a scorecard without evidence or task changes',async()=>{
  const before = Date.parse('2026-08-20T22:00:00Z');
  const ledger = await appendEvent(legacy,review,before);
  const initial = await audit(ledger,before), later = await audit(ledger,first);
  assert.equal(initial.forecasts[0].reviews[0].stale,false);
  assert.equal(later.forecasts[0].reviews[0].stale,true);
  assert.deepEqual(initial.forecasts[0].history,later.forecasts[0].history);
  assert.deepEqual(initial.followUps,later.followUps);
});

test('process closure and reopening also work on an unassigned task',async()=>{
  const processClosure = {...close,horizon:null,observationId:null,note:'Updated the desk procedure.'};
  const closed = await appendEvent(await originalReview(),processClosure,first+1);
  const reopened = await appendEvent(closed,reopen,first+2);
  assert.equal((await queue(reopened,first+2))[0].state,'open');
  assert.equal((await queue(reopened,first+2))[0].owner,null);
});

test('queue spans cases, orders exceptions deterministically and rejects cross-case closure',async()=>{
  let ledger = await originalReview();
  const frozen = legacy.events[0].command;
  const packet = {...frozen.packet,preparedBy:'Other synthetic researcher'};
  const receipt = await validationReceipt(packet,Date.parse(frozen.receipt.checkedAt));
  ledger = await appendEvent(ledger,{type:'register',id:'second',packet,receipt},first+1);
  ledger = await appendEvent(ledger,{...review,id:'second'},first+2);
  ledger = await appendEvent(ledger,assign,first+3);
  const rows = await queue(ledger,first+801);
  assert.deepEqual(rows.map(r=>[r.id,r.reviewSeq,r.overdue]),[[id,4,true],['second',6,false]]);
  await assert.rejects(()=>appendEvent(ledger,{...close,id:'second',reviewSeq:4},first+804),/retrospective/);
  await assert.rejects(()=>appendEvent(ledger,{...close,id:'second',reviewSeq:6},first+804),/evidence/);
});

test('impossible transitions, forged references and invalid deadlines fail before any state is written',async()=>{
  const l = await originalReview();
  const bad = [reopen,{...assign,dueAt:iso(first)},{...assign,dueAt:'2026-08-22'},{...assign,actor:''},
    {...assign,reviewSeq:'4'},{...close,horizon:'24h'},{...close,note:' '},{...close,horizon:null}];
  for (const command of bad) await assert.rejects(()=>appendEvent(l,command,first+1));
  const closed = await appendEvent(l,close,first+2);
  for (const cmd of [close,assign]) await assert.rejects(()=>appendEvent(closed,cmd,first+3),/closed/);
  const forged = structuredClone(closed), e = forged.events.at(-1);
  e.command.reviewSeq = 511;
  e.hash = sha(JSON.stringify([e.seq,e.at,e.previous,e.command])); forged.head=e.hash;
  await assert.rejects(()=>verifyLedger(forged),/retrospective/);
  assert.equal((await queue(l,first+1))[0].state,'open');
});

test('separate CLI sessions restore a v2.0 review, complete tasks, restart and reproduce old and current queues',async t=>{
  const dir = await mkdtemp(join(tmpdir(),'follow-up-cli-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const db = join(dir,'local.db'),copy = join(dir,'restored.db'),file = join(dir,'handoff.json');
  const cli = (db,...args) => spawnSync(process.execPath,['tools/forecast-register.mjs',db,...args],{encoding:'utf8'});
  const ok = result => {assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);};
  await writeFile(file,JSON.stringify(await originalReview()));
  ok(cli(db,'restore',file));
  const original = ok(cli(db,'follow-ups',iso(first)));
  ok(cli(db,'assign',id,'4','Local alias','Task owner',iso(Date.now()+86400000),'Inspect fixture.'));
  ok(cli(db,'close',id,'4','Task owner','Retained record checked.','12h',captureId));
  const done = ok(cli(db,'follow-ups')).followUps;
  assert.equal(done[0].state,'closed');
  assert.equal(cli(db,'close',id,'4','Task owner','Duplicate closure.').status,2);
  const archived = cli(db,'backup').stdout;
  await writeFile(file,archived); ok(cli(copy,'restore',file));
  assert.equal(cli(copy,'backup').stdout,archived);
  assert.deepEqual(ok(cli(copy,'follow-ups')).followUps,done);
  assert.deepEqual(ok(cli(copy,'follow-ups',iso(first))),original);
  ok(cli(copy,'reopen',id,'4','Reviewer','Recheck the source.'));
  assert.equal(ok(cli(copy,'follow-ups')).followUps[0].state,'assigned');
  assert.equal(ok(cli(db,'follow-ups')).followUps[0].state,'closed');
});
