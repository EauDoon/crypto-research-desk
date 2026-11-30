import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { validationReceipt } from '../web/packet-receipts.js';
import { parseLedger } from '../web/packet-parse.js';
import { appendEvent, emptyLedger, report, verifyLedger } from '../web/forecast-ledger.js';

const packet = JSON.parse(await readFile(new URL('../examples/demo-packet.json',import.meta.url)));
const start = Date.parse('2026-08-20T09:30:00Z');
const end = Date.parse(packet.horizons[0].endAt);
const receipt = await validationReceipt(packet,start);
const registration = {type:'register',id:'demo',packet,receipt};
const at = t => new Date(t).toISOString();
const sha = text => createHash('sha256').update(text).digest('hex');
const capture = (price,source='one') => JSON.stringify({
  symbol:packet.asset.symbol,quoteCurrency:packet.asset.quoteCurrency,venue:packet.asset.venue,
  observedAt:at(end),capturedAt:at(end+1),price,sourceUrl:'https://example.com/'+source,
})+'\n';
const one = capture(94), two = capture(106,'two');
const observe = text => ({type:'observe',id:'demo',horizon:'12h',capture:text});
const decision = (type,text) => ({type,id:'demo',horizon:'12h',observationId:sha(text),reason:'Checked the retained source.'});
const review = {type:'review',id:'demo',reviewer:'Fixture reviewer',lesson:'Two retained records disagree.',followUp:'Check the original boundary next review.'};
const open = () => appendEvent(emptyLedger(),registration,start);
const get = (ledger,t) => report(ledger,at(t));
const row = result => result.forecasts[0].horizons[0];
async function conflicted() {
  let ledger = await open();
  ledger = await appendEvent(ledger,{...observe(one),artifact:'AP8K'},end+1000);
  return appendEvent(ledger,observe(two),end+2000);
}
test('registration requires verified receipt, unique identity and locally early custody',async()=>{
  const initial = await open();
  await assert.rejects(()=>appendEvent(initial,{...registration,id:'alias'},start),/already registered/);
  await assert.rejects(()=>appendEvent(initial,registration,start),/already registered/);
  await assert.rejects(()=>appendEvent(emptyLedger(),{...registration,packet:{...packet,thesis:'change'}},start),/receipt/);
  await assert.rejects(()=>appendEvent(emptyLedger(),registration,start-1),/registration time/);
  const late = await appendEvent(emptyLedger(),registration,end);
  assert.equal(row(await get(late,end)).state,'late_registration');
  assert.equal((await get(late,start)).forecasts.length,0);
  assert.equal(row(await get(initial,start)).state,'not_matured');
});
test('knowledge cutoff, retained bytes, conflict, reasoned resolution, withdrawal and review drift',async()=>{
  let ledger = await conflicted();
  assert.equal(row(await get(ledger,end+999)).state,'observation_unavailable');
  const first = row(await get(ledger,end+1000));
  assert.equal(first.observations.length,1);
  assert.equal(first.observations[0].sourceArtifactSha256,sha(Buffer.from([0,255,10])));
  assert.equal(first.observations[0].sourceArtifactBytes,3);
  assert.equal(first.captureSha256,sha(one));
  assert.equal(first.brier,0.375);
  const conflict = row(await get(ledger,end+2000));
  assert.equal(conflict.observations.length,2);
  assert.equal(conflict.state,'disputed');
  assert.equal(conflict.brier,undefined);
  ledger = await appendEvent(ledger,decision('adjudicate',two),end+3000);
  ledger = await appendEvent(ledger,review,end+4000);
  let f = (await get(ledger,end+4000)).forecasts[0];
  assert.equal(f.horizons[0].outcome,'Bull');
  assert.equal(f.reviews[0].stale,false);
  assert.equal(f.history[3].reason,decision('adjudicate',two).reason);
  ledger = await appendEvent(ledger,decision('withdraw',two),end+5000);
  f = (await get(ledger,end+5000)).forecasts[0];
  assert.equal(f.horizons[0].outcome,'Base');
  assert.equal(f.horizons[0].observations[1].withdrawn,true);
  assert.equal(f.reviews[0].stale,true);
  assert.equal(f.reviews[0].snapshot[0].outcome,'Bull');
  const earlier = await get(ledger,end+2000);
  assert.equal(row(earlier).state,'disputed');
  assert.equal(earlier.forecasts[0].reviews.length,0);
  assert.equal(earlier.cohorts.find(c=>c.horizon==='12h').meanBrier,null);
  const restored = parseLedger(JSON.stringify(ledger));
  assert.deepEqual(await get(restored,end+5000),await get(ledger,end+5000));
  assert.equal(restored.events[1].command.capture,one);
  assert.equal(restored.events[1].command.artifact,'AP8K');
});
test('cohort denominator includes late/missing forecasts and never pools horizons',async()=>{
  let ledger = await appendEvent(await open(),observe(one),end+5);
  const other = {...packet,preparedBy:'Another fixture analyst'};
  ledger = await appendEvent(ledger,{...registration,id:'late',packet:other,receipt:await validationReceipt(other,start)},end+6);
  const result = await get(ledger,end+6);
  assert.equal(result.cohorts.length,4);
  assert.deepEqual(result.cohorts[0],{kind:'synthetic',horizon:'12h',total:2,scored:1,
    states:{scored:1,late_registration:1},meanBrier:0.375});
});
test('corrupt, duplicate and semantically impossible logs fail closed',async()=>{
  const ledger = await conflicted();
  const broken = structuredClone(ledger); broken.events[1].command.capture = two;
  await assert.rejects(()=>verifyLedger(broken),/checksum/);
  await assert.rejects(()=>verifyLedger({...ledger,events:ledger.events.slice(0,-1)}),/head/);
  const forged = structuredClone(ledger);
  const event = forged.events.at(-1);
  event.command = decision('withdraw',two);
  event.hash = sha(JSON.stringify([event.seq,event.at,event.previous,event.command]));
  forged.head = event.hash;
  await assert.rejects(()=>verifyLedger(forged),/active evidence/);
  assert.throws(()=>parseLedger('{"head":null,"head":null}'),/Duplicate/);
  await assert.rejects(()=>appendEvent(ledger,observe(one),end+3000),/already/);
  await assert.rejects(()=>appendEvent(ledger,review,start-1),/chronology/);
  await assert.rejects(()=>get(ledger,Date.now()+86400000),/as-of/);
});
test('bad observation inputs and ungrounded decisions cannot change custody',async()=>{
  const ledger = await open();
  for (const changes of [{venue:'other'},{capturedAt:at(end+3000)},{observedAt:at(end-1)},
    {sourceUrl:'http://localhost/'},{price:-1},{invented:true}]) {
    await assert.rejects(()=>appendEvent(ledger,observe(JSON.stringify({...JSON.parse(one),...changes})),end+2000));
  }
  for (const data of [{...observe(one),artifact:'?='},{...observe(one),artifact:'a'.repeat(88000)},
    observe('x'.repeat(16385)),decision('withdraw',one),review]) {
    await assert.rejects(()=>appendEvent(ledger,data,start));
  }
  const single = await appendEvent(ledger,observe(one),end+2);
  await assert.rejects(()=>appendEvent(single,decision('adjudicate',one),end+3),/competing/);
  assert.equal(ledger.events.length,1);
});
test('CLI processes restart, handle parallel writers, roll back an interrupted transaction and restore a handoff', async t=>{
  const dir = await mkdtemp(join(tmpdir(),'register-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const db = join(dir,'desk.sqlite'), archive = join(dir,'backup.json'), script = 'tools/forecast-register.mjs';
  const run = (path,...args)=>spawnSync(process.execPath,[script,path,...args],{encoding:'utf8'});
  const ok = r => {assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
  const ledger = await conflicted();
  await writeFile(archive,JSON.stringify(ledger));
  ok(run(db,'restore',archive));
  const saved = ok(run(db,'backup'));
  assert.deepEqual(saved,ledger);
  const report1 = ok(run(db,'report',at(end+1500)));
  assert.equal(row(report1).outcome,'Base');
  assert.equal(run(db,'restore',archive).status,2);
  const interrupted = spawnSync(process.execPath,['--input-type=module','-e',
    "import {DatabaseSync} from 'node:sqlite';const d=new DatabaseSync(process.argv[1]);d.exec(\"BEGIN IMMEDIATE;UPDATE forecast_register_v2 SET body='partial'\");process.exit(9);",db]);
  assert.equal(interrupted.status,9);
  assert.equal(ok(run(db,'verify')).head,ledger.head);
  const worker = name => new Promise(resolve=>{
    const p = spawn(process.execPath,[script,db,'review','demo',name,'Check the venue.','Revisit source quality.']);
    p.on('exit',resolve);
  });
  assert.deepEqual(await Promise.all([worker('First'),worker('Second')]),[0,0]);
  assert.equal(ok(run(db,'report')).forecasts[0].reviews.length,2);
  const evidence = join(dir,'evidence.json'), artifact = join(dir,'artifact.bin');
  await writeFile(evidence,capture(93,'third')); await writeFile(artifact,Buffer.from([255,10]));
  ok(run(db,'observe','demo','12h',evidence,artifact));
  ok(run(db,'adjudicate','demo','12h',sha(one),'Selected the retained fixture.'));
  ok(run(db,'withdraw','demo','12h',sha(two),'Superseded capture.'));
  let actual = ok(run(db,'backup'));
  await writeFile(archive,JSON.stringify(actual));
  const restored = join(dir,'recovered.sqlite');
  ok(run(restored,'restore',archive));
  assert.deepEqual(ok(run(restored,'backup')),actual);
  const rf = join(dir,'receipt.json'); await writeFile(rf,JSON.stringify(receipt));
  const fresh = join(dir,'fresh.sqlite'); ok(run(fresh,'init'));
  ok(run(fresh,'register','new','examples/demo-packet.json',rf));
  assert.equal(row(ok(run(fresh,'report'))).state,'late_registration');
  const raw = new DatabaseSync(restored); raw.prepare("UPDATE forecast_register_v2 SET body='{}'").run();raw.close();
  assert.equal(run(restored,'verify').status,2);
  assert.equal(run(restored,'init').status,2);
});
