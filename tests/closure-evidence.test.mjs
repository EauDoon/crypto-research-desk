import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendEvent, emptyLedger, reopenReviewedClosure, report } from '../web/forecast-ledger.js';
import { closureEvidence } from '../web/forecast-sources.js';
import { syntheticClosureArchive } from '../examples/synthetic-closure.mjs';
import { syntheticHandoffArchives } from '../examples/synthetic-handoff.mjs';

const ledger = await syntheticClosureArchive();
const [,observation,review,close,withdrawal] = ledger.events;
const id = observation.command.id;
const when = hhmm => '2026-08-20T'+hhmm+':00Z';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const reopen = { type:'reopen', id, reviewSeq:review.seq, actor:'Operator', note:'Investigate retained venue rows.' };

test('dated closures read their own retained source after a score correction', async () => {
  const before = await closureEvidence(ledger,when('21:39'));
  assert.deepEqual(before.summary,{closed:0,evidenceLinked:0,procedureOnly:0,needsReview:0});
  const at = await closureEvidence(ledger,close.at);
  const e = at.rows[0].evidence;
  const bytes = Buffer.from(observation.command.artifact,'base64');
  const worksheet = JSON.parse(observation.command.capture);
  const expected = JSON.parse(bytes).observations.flatMap((r,i) =>
    r.symbol === worksheet.symbol && r.venue === worksheet.venue && r.quoteCurrency === worksheet.quoteCurrency &&
    Date.parse(r.observedAt) === Date.parse(worksheet.observedAt) ? [{row:i+1,price:r.price}] : []);
  assert.equal(at.head,close.hash);
  assert.equal(at.rows[0].closeHash,close.hash);
  assert.deepEqual([e.status,e.worksheetPrice,e.withdrawn,e.scoredSource,e.sourceArtifactSha256,e.observationId,e.matches],
    ['mismatch',90,false,true,sha(bytes),sha(observation.command.capture),expected]);
  assert.deepEqual(expected,[{row:2,price:110},{row:3,price:110}]);
  assert.equal((await report(ledger,close.at)).followUps[0].needsReview,false);
  assert.equal(at.summary.needsReview,1);
  const withdrawn = await closureEvidence(ledger,withdrawal.at);
  assert.deepEqual([withdrawn.rows[0].evidence.withdrawn,withdrawn.rows[0].evidence.scoredSource],[true,false]);
  const later = (await closureEvidence(ledger,when('23:00'))).rows[0];
  assert.deepEqual(later,withdrawn.rows[0]);
  assert.equal((await report(ledger,when('23:00'))).forecasts[0].horizons[0].observedPrice,110);
  const tampered = structuredClone(ledger);
  tampered.events[1].command.artifact = Buffer.from('changed').toString('base64');
  await assert.rejects(closureEvidence(tampered,when('23:00')),/checksum/);
});

test('same worksheet digest in different cases has independent source status, even when withdrawn; procedure work stays separate',async () => {
  let {prefix:state} = await syntheticHandoffArchives();
  const at = Date.parse(observation.at);
  const tape = JSON.parse(Buffer.from(observation.command.artifact,'base64'));
  tape.observations = [ {...tape.observations[1],price:90} ];
  const other = {...observation.command,id:'demo-bull',artifact:Buffer.from(JSON.stringify(tape)).toString('base64')};
  for (const command of [observation.command,other]) state = await appendEvent(state,command,at);
  for (const [caseId,procedure] of [[id,false],['demo-bull',false],['demo-bull',true]]) {
    state = await appendEvent(state,{...review.command,id:caseId},at);
    state = await appendEvent(state,{...close.command,reviewSeq:state.events.length,id:caseId,
      ...(procedure ? {horizon:null,observationId:null} : {})},at);
  }
  const active = await closureEvidence(state,observation.at);
  assert.deepEqual(active.summary,{closed:3,evidenceLinked:2,procedureOnly:1,needsReview:1});
  assert.deepEqual(active.rows.map(r=>[r.id,r.evidence.status,r.needsReview]),[[id,'mismatch',true],['demo-bull','matched',false]]);
  assert.equal(active.rows[0].evidence.observationId,active.rows[1].evidence.observationId);
  assert.notEqual(active.rows[0].evidence.sourceArtifactSha256,active.rows[1].evidence.sourceArtifactSha256);
  const otherClosed = active.rows[1];
  await assert.rejects(reopenReviewedClosure(state,{...reopen,id:'demo-bull',reviewSeq:otherClosed.reviewSeq},active.rows[0].closeHash,at),/no longer current/);
  await assert.rejects(reopenReviewedClosure(state,{...reopen,id:'demo-bull',reviewSeq:state.events.length-1},state.head,at),/no longer current/);
  state = await appendEvent(state,{...withdrawal.command,id:'demo-bull'},at+1);
  assert.equal((await closureEvidence(state,new Date(at+1).toISOString())).summary.needsReview,2);
  assert.deepEqual(await closureEvidence(state,observation.at),active);
});

test('missing files stay inspectable; a re-closed task requires its new receipt even when its note and evidence are identical',async () => {
  let state = emptyLedger();
  for (const evt of ledger.events.slice(0,4)) {
    const cmd = {...evt.command};
    delete cmd.artifact;
    state = await appendEvent(state,cmd,Date.parse(evt.at));
  }
  const early = await closureEvidence(state,close.at);
  assert.equal(early.rows[0].evidence.status,'missing_artifact');
  assert.equal(early.rows[0].needsReview,true);
  const at = Date.parse(close.at)+1;
  state = await reopenReviewedClosure(state,reopen,early.rows[0].closeHash,at);
  state = await appendEvent(state,close.command,at+1);
  await assert.rejects(reopenReviewedClosure(state,reopen,early.rows[0].closeHash,at+2),/no longer current/);
  assert.deepEqual(await closureEvidence(state,close.at),early);
  const current = await closureEvidence(state,new Date(at+1).toISOString());
  assert.notEqual(early.rows[0].closeHash,current.rows[0].closeHash);
  state = await reopenReviewedClosure(state,reopen,current.rows[0].closeHash,at+2);
  assert.equal((await closureEvidence(state,new Date(at+2).toISOString())).rows.length,0);
});

test('SQLite pins reopening across competing writers and reconstructs dated reports in a clean database',async t => {
  const dir = await mkdtemp(join(tmpdir(),'closure-evidence-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const invoke = promisify(execFile);
  const cli = async (db,...args)=>(await invoke(process.execPath,['tools/forecast-register.mjs',join(dir,db),...args])).stdout;
  const file = join(dir,'backup.json');
  await writeFile(file,JSON.stringify(ledger));
  await cli('original','restore',file);
  const dates = ['21:39','21:40','22:30','23:00'].map(when);
  const dated = await Promise.all(dates.map(d=>cli('original','closure-evidence',d)));
  const args = ['reopen-closure',id,String(review.seq),close.hash,reopen.actor,reopen.note];
  const writers = await Promise.allSettled([cli('original',...args),cli('original',...args)]);
  assert.equal(writers.filter(w=>w.status==='fulfilled').length,1);
  const rejection = writers.find(w=>w.status==='rejected').reason;
  assert.equal(rejection.code,2); assert.match(rejection.stderr,/no longer current/);
  const backup = await cli('original','backup');
  assert.equal(JSON.parse(backup).events.length,ledger.events.length+1);
  await writeFile(file,backup); await cli('restored','restore',file);
  assert.equal(await cli('restored','backup'),backup);
  assert.deepEqual(await Promise.all(dates.map(d=>cli('restored','closure-evidence',d))),dated);
  assert.equal(JSON.parse(await cli('restored','follow-ups')).followUps[0].state,'open');
  assert.equal(JSON.parse(await cli('restored','closure-evidence')).rows.length,0);
});
