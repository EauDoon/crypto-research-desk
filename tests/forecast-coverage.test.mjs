import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { syntheticCoverageArchive } from '../examples/synthetic-coverage.mjs';
import { syntheticRevisionArchive } from '../examples/synthetic-revisions.mjs';
import { appendEvent, emptyLedger } from '../web/forecast-ledger.js';
import { coverageAudit, verifyCoverage } from '../web/forecast-coverage.js';
import { parseCoverageReport, parseLedger } from '../web/packet-parse.js';
import { validationReceipt } from '../web/packet-receipts.js';

const fixture = await syntheticCoverageArchive();
const [a,b] = fixture.events.map(e=>e.command);
const start = Date.parse(fixture.events[0].at), end = Date.parse(a.packet.horizons[0].endAt);
const iso = ms => new Date(ms).toISOString();
const atA = fixture.events[2].at, atB = fixture.events[3].at;
const group = (audit,id='12h') => audit.groups.find(g=>g.horizon===id);
function prefix(n) {
  const events=fixture.events.slice(0,n);
  return {...fixture,events,head:events.at(-1)?.hash ?? null};
}
async function register(ledger,id,weights,when) {
  const packet=structuredClone(a.packet); packet.asset.symbol=id;
  packet.horizons[0].scenarios.forEach((s,i)=>{s.probability=weights[i];});
  const receipt=await validationReceipt(packet,start);
  return appendEvent(ledger,{type:'register',id,packet,receipt},when);
}
async function observe(ledger,id,price,when) {
  const row=JSON.parse(fixture.events[2].command.capture);
  const capture=JSON.stringify({...row,symbol:id,price,sourceUrl:'https://example.com/'+id+'/'+price});
  return appendEvent(ledger,{type:'observe',id,horizon:'12h',capture},when);
}
test('delayed loss reverses the scored-only sample while earlier reports remain reproducible',async()=>{
  const early=await coverageAudit(fixture,atA), late=await coverageAudit(fixture,atB);
  const first=group(early), second=group(late);
  assert.deepEqual([first.registered,first.eligible,first.scored,first.missing],[2,2,1,1]);
  assert.deepEqual([first.observedMeanBrier,first.lowerMeanBrier,first.upperMeanBrier,first.comparison],
    [0,0,1,'includes_uniform']);
  assert.deepEqual([second.observedMeanBrier,second.lowerMeanBrier,second.upperMeanBrier,second.comparison],
    [1,1,1,'above_uniform']);
  assert.deepEqual(early,await coverageAudit(prefix(3),atA));
  assert.equal(early.head,fixture.events[2].hash);
  assert.equal((await verifyCoverage(fixture,early)).verified,true);
  const pending=group(early,'24h');
  assert.equal(pending.excluded.not_matured,2);assert.equal(pending.comparison,'no_eligible_cases');
  assert.equal(pending.lowerMeanBrier,null);assert.equal(pending.upperMeanBrier,null);
  const empty=await coverageAudit(fixture,iso(start-1));
  assert.deepEqual(empty.groups,[]);assert.deepEqual(empty.cases,[]);assert.equal(empty.head,null);
});

test('an independent Cartesian enumeration bounds asymmetric missing and disputed cases',async()=>{
  const weights=[[73,21,6],[12.34,67.89,19.77],[2.22,45.67,52.11]];
  let ledger=emptyLedger();
  for(const [i,w] of weights.entries()) ledger=await register(ledger,'CASE-'+i,w,start+i);
  ledger=await observe(ledger,'CASE-0',100,end+100000);
  ledger=await observe(ledger,'CASE-2',90,end+100001);
  ledger=await observe(ledger,'CASE-2',110,end+100002);
  const audited=await coverageAudit(ledger,iso(end+100002)), result=group(audited);
  // Independent oracle: compute squared error for each complete outcome assignment.
  const loss=(w,outcome)=>w.reduce((sum,v,j)=>sum+(v/100-(j===outcome?1:0))**2,0);
  const possibilities=[];
  for(let x=0;x<3;x++) for(let y=0;y<3;y++) {
    possibilities.push((loss(weights[0],1)+loss(weights[1],x)+loss(weights[2],y))/3);
  }
  assert.equal(result.missing,2);
  assert.deepEqual(audited.cases.filter(c=>c.horizon==='12h').map(c=>c.state),
    ['scored','observation_unavailable','disputed']);
  assert.ok(Math.abs(result.lowerMeanBrier-Math.min(...possibilities))<1e-12);
  assert.ok(Math.abs(result.upperMeanBrier-Math.max(...possibilities))<1e-12);
  assert.ok(Math.abs(result.observedMeanBrier-loss(weights[0],1))<1e-12);
});

test('an exact uniform-benchmark tie is distinct from a range touching the benchmark',async()=>{
  let ledger=await register(prefix(2),'SYN-C',[100,0,0],start+2);
  ledger=await observe(ledger,'SYN-A',90,end+100000);
  ledger=await observe(ledger,'SYN-B',110,end+100001);
  const touching=group(await coverageAudit(ledger,iso(end+100001)));
  assert.equal(touching.lowerMeanBrier,2/3);assert.equal(touching.comparison,'includes_uniform');
  assert.equal(touching.sharedTargets.comparison,'includes_uniform');
  ledger=await observe(ledger,'SYN-C',90,end+100002);
  const tie=group(await coverageAudit(ledger,iso(end+100002)));
  assert.equal(tie.lowerMeanBrier,2/3);assert.equal(tie.upperMeanBrier,2/3);assert.equal(tie.comparison,'equals_uniform');
  assert.equal(tie.sharedTargets.comparison,'equals_uniform');
});

test('revisions never increase root coverage, legacy skew and late custody each carry their own exclusion',async()=>{
  const revised=await coverageAudit(await syntheticRevisionArchive(),atB);
  assert.equal(revised.cases.length,4);assert.ok(revised.cases.every(c=>c.id==='demo-original'));
  const when=Date.parse(a.packet.riskReview.reviewedAt)-120000;
  const command={...a,receipt:await validationReceipt(a.packet,when)};
  const event={seq:1,at:iso(when),previous:null,command};
  event.hash=createHash('sha256').update(JSON.stringify([1,event.at,null,command])).digest('hex');
  let ledger={...emptyLedger(),head:event.hash,events:[event]};
  ledger=await appendEvent(ledger,b,end+1);
  const audit=await coverageAudit(ledger,iso(end+1));
  assert.deepEqual(group(audit).excluded,{not_matured:0,late_registration:1,input_time_mismatch:1});
  assert.equal(group(audit).eligible,0);
  assert.ok(audit.cases.filter(c=>c.horizon==='12h').every(c=>c.observedBrier===null&&c.lowerBrier===null));
});

test('verification rejects altered metrics, cases, scope, earlier prefix and different history; harmless object reordering verifies',async()=>{
  const audit=await coverageAudit(fixture,atA);
  for(const change of [x=>x.groups[0].eligible++,x=>x.cases.pop(),x=>x.groups[0].observedMeanBrier=1,
    x=>x.head=fixture.head,x=>x.eventCount++,x=>x.extra=true,x=>x.asOf=atB]){
    const v=structuredClone(audit);change(v);await assert.rejects(()=>verifyCoverage(fixture,v));
  }
  const reverse=Object.fromEntries(Object.entries(audit).reverse());
  assert.equal((await verifyCoverage(fixture,reverse)).eventCount,3);
  await assert.rejects(()=>verifyCoverage(prefix(2),audit),/history/);
  const different=await observe(prefix(2),'SYN-A',91,Date.parse(atA));
  await assert.rejects(()=>verifyCoverage(different,audit),/history/);
  const tied=await observe(prefix(3),'SYN-B',110,Date.parse(atA));
  await assert.rejects(()=>verifyCoverage(tied,audit),/history/);
  assert.throws(()=>parseCoverageReport('{"head":null,"head":null}'),/Duplicate/);
  assert.equal(parseCoverageReport(JSON.stringify({cases:Array(2048).fill(1)})).cases.length,2048);
  assert.throws(()=>parseCoverageReport(JSON.stringify({cases:Array(2049).fill(1)})),/array/i);
  assert.throws(()=>parseLedger(JSON.stringify({events:Array(513).fill(1)})),/array/i);
});

test('separate CLI processes export, verify after growth, reject edits, and reproduce from a restored SQLite workspace',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'coverage-study-')); t.after(()=>rm(dir,{recursive:true,force:true}));
  const db=join(dir,'register.db'), other=join(dir,'recovered.db'), archiveFile=join(dir,'archive.json'), auditFile=join(dir,'audit.json');
  const run=(path,...args)=>spawnSync(process.execPath,['tools/forecast-register.mjs',path,...args],{encoding:'utf8'});
  const ok=r=>{assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
  await writeFile(archiveFile,JSON.stringify(prefix(3)));ok(run(db,'restore',archiveFile));
  const exported=run(db,'coverage',atA);const audit=ok(exported);await writeFile(auditFile,exported.stdout);
  const observation=join(dir,'capture.json');await writeFile(observation,fixture.events[3].command.capture);
  ok(run(db,'observe',b.id,'12h',observation));
  assert.equal(ok(run(db,'verify-coverage',auditFile)).head,audit.head);
  const backup=run(db,'backup');ok(backup);await writeFile(archiveFile,backup.stdout);ok(run(other,'restore',archiveFile));
  assert.deepEqual(ok(run(other,'coverage',atA)),audit);
  assert.equal(ok(run(other,'verify-coverage',auditFile)).verified,true);
  audit.groups[0].upperMeanBrier=0;await writeFile(auditFile,JSON.stringify(audit));
  assert.equal(run(other,'verify-coverage',auditFile).status,2);assert.equal(run(other,'backup').stdout,backup.stdout);
});
