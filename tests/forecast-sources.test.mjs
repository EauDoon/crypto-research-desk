import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { emptyLedger,appendEvent,report } from '../web/forecast-ledger.js';
import { sourceAudit } from '../web/forecast-sources.js';
import { syntheticSourceExample } from '../examples/synthetic-source-audit.mjs';
import { syntheticHandoffArchives } from '../examples/synthetic-handoff.mjs';

const {ledger,tape} = await syntheticSourceExample();
const {prefix} = await syntheticHandoffArchives();
const cutoff = hhmm=>'2026-08-20T'+hhmm+':00Z';
const ended = Date.parse(cutoff('21:30'));
const observation = ledger.events[1].command;
const worksheet = JSON.parse(observation.capture);
const quote = tape.observations[1];
const b64 = value=>Buffer.from(value).toString('base64');
const sha = value=>createHash('sha256').update(value).digest('hex');
const source = observations=>JSON.stringify({...tape,observations});
async function readOne(bytes) {
  const command={...observation};
  if (bytes === undefined) delete command.artifact;
  else command.artifact=b64(bytes);
  const state=await appendEvent(prefix,command,ended);
  return (await sourceAudit(state,cutoff('22:00'))).rows[0];
}

test('as-of source evidence identifies the selected price, preservation on withdrawal and a corrected worksheet',async()=>{
  const before=await sourceAudit(ledger,cutoff('21:05'));
  assert.equal(before.eventCount,1);assert.deepEqual(before.rows,[]);
  const early=await sourceAudit(ledger,cutoff('22:00'));
  const [bad]=early.rows;
  assert.deepEqual([early.head,bad.recordedAt,bad.status,bad.scoredSource,bad.withdrawn],
    [ledger.events[1].hash,ledger.events[1].at,'mismatch',true,false]);
  assert.equal(bad.observationId,sha(observation.capture));
  assert.equal(bad.sourceArtifactSha256,sha(Buffer.from(observation.artifact,'base64')));
  // Independent row enumeration against the original source bytes and worksheet.
  const documented=JSON.parse(Buffer.from(observation.artifact,'base64'));
  const expected=documented.observations.flatMap((r,i)=>
    [r.symbol,r.venue,r.quoteCurrency,Date.parse(r.observedAt)].join('|') ===
    [worksheet.symbol,worksheet.venue,worksheet.quoteCurrency,Date.parse(worksheet.observedAt)].join('|')
      ? [{row:i+1,price:r.price}] : []);
  assert.deepEqual(bad.matches,expected);
  assert.equal(early.summary.scoredSourcesNeedingReview,1);
  const withdrawn=await sourceAudit(ledger,cutoff('22:30'));
  assert.equal(withdrawn.rows.length,1);assert.equal(withdrawn.rows[0].withdrawn,true);
  assert.equal(withdrawn.summary.scoredSources,0);
  const corrected=await sourceAudit(ledger,cutoff('23:00'));
  assert.deepEqual(corrected.rows.map(r=>[r.status,r.scoredSource,r.withdrawn]),
    [['mismatch',false,true],['matched',true,false]]);
  assert.deepEqual(corrected.summary,{observations:2,scoredSources:1,matchedScoredSources:1,scoredSourcesNeedingReview:0});
  assert.equal(corrected.rows[1].sourceArtifactSha256,bad.sourceArtifactSha256);
  assert.notEqual(corrected.rows[1].observationId,bad.observationId);
  const h=(await report(ledger,cutoff('22:00'))).forecasts[0].horizons[0];
  assert.equal(h.observedPrice,90);assert.equal(h.brier,0);
});

test('a supported tape must match the complete target, preserve equal rows and withhold contradictory prices',async()=>{
  const r={...quote,price:90};
  const distractions=[{...r,symbol:'OTHER'},{...r,quoteCurrency:'EUR'},{...r,venue:r.venue+' '},
    {...r,observedAt:'2026-08-20T21:00:00.001Z'}];
  assert.equal((await readOne(source(distractions))).status,'no_target');
  const matched=await readOne(source([...distractions,r,{...r,observedAt:'2026-08-20T21:00:00Z'}]));
  assert.equal(matched.status,'matched');assert.deepEqual(matched.matches,[{row:5,price:90},{row:6,price:90}]);
  const conflict=await readOne(source([r,quote]));
  assert.deepEqual([conflict.status,conflict.matches],['conflicting_rows',[{row:1,price:90},{row:2,price:110}]]);
  assert.equal((await readOne(source([r]).replace('"price":90','"price":9e1'))).status,'matched');
  assert.equal((await readOne(source([]))).status,'no_target');
  assert.equal((await readOne(source(Array(128).fill(r)))).matches.length,128);
});

test('opaque bytes, absent evidence and malformed structured sources remain distinguishable',async()=>{
  for (const [bytes,status] of [
    [undefined,'missing_artifact'],[Buffer.from([255,254,0]),'unsupported_artifact'],
    ['unstructured local note','unsupported_artifact'],[JSON.stringify(worksheet),'unsupported_artifact'],
    ['{"format":"crypto-research-quote-tape.v1",','invalid_tape'],[source(Array(129).fill(quote)),'invalid_tape'],
    [source([{...quote,price:'110'}]),'invalid_tape'],[source([quote,{...quote,observedAt:'no offset'}]),'invalid_tape'],
    [source([quote]).replace('"price":110','"price":110,"price":90'),'invalid_tape'],
    [source([quote,{...quote,price:-1}]),'invalid_tape'],
    [source([quote]).replace('"price":110','"price":110.00000000000000001'),'invalid_tape'],
  ]) {
    const row=await readOne(bytes);
    assert.equal(row.status,status);assert.deepEqual(row.matches,[]);
    assert.equal(row.sourceArtifactSha256,bytes === undefined ? null : sha(bytes));
  }
});

test('identical worksheet digests on different cases retain separate sources, including disputes and adjudication',async()=>{
  let state=await appendEvent(prefix,observation,ended);
  const different={...observation,id:'demo-bull',artifact:b64(source([{...quote,price:90}]))};
  state=await appendEvent(state,different,ended);
  let audit=await sourceAudit(state,cutoff('22:00'));
  assert.deepEqual(audit.rows.map(r=>[r.id,r.status,r.scoredSource]),[['demo-bear','mismatch',true],['demo-bull','matched',true]]);
  assert.equal(audit.rows[0].observationId,audit.rows[1].observationId);
  const newCapture=JSON.stringify({...worksheet,price:110});
  state=await appendEvent(state,{...observation,capture:newCapture},ended+30000);
  audit=await sourceAudit(state,cutoff('22:00'));
  assert.equal(audit.rows[2].status,'matched');assert.equal(audit.rows[2].scoredSource,false);
  assert.equal(audit.summary.scoredSources,1);
  state=await appendEvent(state,{type:'adjudicate',id:'demo-bear',horizon:'12h',observationId:sha(newCapture),
    reason:'Fictional source references the second worksheet.'},ended+60000);
  audit=await sourceAudit(state,cutoff('22:00'));
  assert.deepEqual(audit.rows.map(r=>r.scoredSource),[false,true,true]);
  assert.equal(audit.summary.matchedScoredSources,2);
});

test('SQLite audits legacy and new archives, reproduces exports after restart and clean restore, and rejects damaged histories',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'source-readback-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const invoke=promisify(execFile);
  const cli=async (db,...args)=>(await invoke(process.execPath,['tools/forecast-register.mjs',join(dir,db),...args])).stdout;
  const file=join(dir,'backup.json');await writeFile(file,JSON.stringify(ledger));
  await cli('desk','restore',file);
  const backup=await cli('desk','backup');
  const exported=await cli('desk','source-audit',cutoff('22:00'));
  assert.deepEqual(JSON.parse(exported),await sourceAudit(ledger,cutoff('22:00')));
  assert.equal(await cli('desk','backup'),backup);
  await writeFile(file,backup);await cli('clean','restore',file);
  assert.equal(await cli('clean','source-audit',cutoff('22:00')),exported);
  assert.equal(JSON.parse(await cli('clean','source-audit',cutoff('23:00'))).summary.matchedScoredSources,1);
  const {continuation}=await syntheticHandoffArchives();
  await writeFile(file,JSON.stringify(continuation));await cli('legacy','restore',file);
  const old=JSON.parse(await cli('legacy','source-audit',cutoff('23:45')));
  assert.ok(old.rows.every(r=>r.status==='missing_artifact'));
  assert.equal(JSON.parse(await cli('legacy','verify-coverage','tests/fixtures/shared-target-coverage-v1.json')).verified,true);
  const damaged=structuredClone(ledger);damaged.events[1].command.artifact=b64('different bytes');
  await assert.rejects(()=>sourceAudit(damaged,cutoff('21:05')),/checksum/);
  assert.equal((await sourceAudit(emptyLedger(),cutoff('21:05'))).head,null);
});
