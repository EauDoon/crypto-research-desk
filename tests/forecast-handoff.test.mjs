import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { syntheticHandoffArchives } from '../examples/synthetic-handoff.mjs';
import { compareHandoff, emptyLedger, prepareHandoffAdvance } from '../web/forecast-ledger.js';

const {prefix,continuation,fork} = await syntheticHandoffArchives();
const pins = (a,b) => ({localHead:a.head,incomingHead:b.head});

test('comparison reports the verified common path and the material differences between equal-time branches',async()=>{
  for (const [a,b,relation,n] of [
    [emptyLedger(),emptyLedger(),'identical',0],[emptyLedger(),prefix,'extension',0],
    [prefix,emptyLedger(),'incoming_behind',0],[prefix,prefix,'identical',2],
    [prefix,continuation,'extension',2],[continuation,prefix,'incoming_behind',2],[continuation,fork,'diverged',2],
  ]) {
    const c=await compareHandoff(a,b);
    assert.deepEqual([c.relation,c.commonEvents,c.commonHead],[relation,n,n ? a.events[n-1].hash : null]);
    for(const [tail,archive] of [[c.localTail,a],[c.incomingTail,b]]) {
      assert.deepEqual(tail.map(e=>e.hash),archive.events.slice(n).map(e=>e.hash));
    }
  }
  const c=await compareHandoff(continuation,fork);
  assert.deepEqual(c.localTail.map(e=>e.at),c.incomingTail.map(e=>e.at));
  assert.match(c.localTail[0].detail,/90 · USD/);
  assert.match(c.incomingTail[0].detail,/91 · USD/);
});

test('advance binds both heads, preserves recipient event representation and makes exact retries read-only',async()=>{
  const local = structuredClone(prefix);
  local.events[0]=Object.fromEntries(Object.entries(local.events[0]).reverse());
  const advanced=await prepareHandoffAdvance(local,continuation,pins(local,continuation));
  assert.equal(advanced.changed,true);assert.equal(advanced.addedEvents,2);
  assert.deepEqual(advanced.ledger,continuation);
  assert.equal(JSON.stringify(advanced.ledger.events.slice(0,2)),JSON.stringify(local.events));
  const retry=await prepareHandoffAdvance(advanced.ledger,continuation,pins(local,continuation));
  assert.equal(retry.ledger,advanced.ledger);assert.equal(retry.changed,false);
  await assert.rejects(()=>prepareHandoffAdvance(prefix,fork,pins(prefix,continuation)),/Incoming head/);
  await assert.rejects(()=>prepareHandoffAdvance(continuation,fork,pins(prefix,fork)),/Local head/);
  await assert.rejects(()=>prepareHandoffAdvance(continuation,fork,pins(continuation,fork)),/diverged/);
  await assert.rejects(()=>prepareHandoffAdvance(continuation,prefix,pins(continuation,prefix)),/incoming_behind/);
  await assert.rejects(()=>prepareHandoffAdvance(prefix,prefix,pins(fork,prefix)),/absent/);
});

test('both tails must replay, including valid-checksum but impossible case histories',async()=>{
  const invalid=structuredClone(continuation);
  const e=invalid.events.at(-1); e.command.id='unregistered';
  e.hash=createHash('sha256').update(JSON.stringify([e.seq,e.at,e.previous,e.command])).digest('hex');
  invalid.head=e.hash;
  for(const [a,b] of [[prefix,invalid],[invalid,prefix],[invalid,invalid]]) {
    await assert.rejects(()=>compareHandoff(a,b),/Forecast ID is unknown/);
  }
});

const invoke = promisify(execFile);
async function cli(db,...args) {
  const {stdout} = await invoke(process.execPath,['tools/forecast-register.mjs',db,...args]);
  return stdout;
}
test('SQLite compares and advances across processes, preserves older evidence, refuses divergent writers and recovers exactly',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'handoff-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=name=>join(dir,name);
  for(const [file,ledger] of Object.entries({prefix,continuation,fork})) await writeFile(path(file),JSON.stringify(ledger));
  const db=path('recipient'), clean=path('recovered');
  await cli(db,'restore',path('prefix'));
  const earlier='2026-08-20T22:00:00Z';
  const active=await cli(db,'coverage',earlier);
  await writeFile(path('audit'),active);
  const late=await cli(db,'coverage','2026-08-20T23:30:00Z');
  await writeFile(path('late'),late);
  const localBytes=await cli(db,'backup');
  const preview=JSON.parse(await cli(db,'compare-handoff',path('continuation')));
  assert.deepEqual([preview.relation,preview.commonEvents,preview.incomingTail.length],['extension',2,2]);
  assert.equal(await cli(db,'backup'),localBytes);
  await assert.rejects(()=>cli(db,'advance-handoff',path('fork'),prefix.head,continuation.head),{code:2});
  assert.equal(await cli(db,'backup'),localBytes);
  const attempt=async (name,archive)=>JSON.parse(await cli(db,'advance-handoff',path(name),prefix.head,archive.head));
  const pair=await Promise.allSettled([attempt('continuation',continuation),attempt('fork',fork)]);
  assert.equal(pair.filter(r=>r.status==='fulfilled').length,1);
  const win=pair[0].status==='fulfilled' ? 'continuation' : 'fork', loser=win==='fork' ? 'continuation' : 'fork';
  const winner=win==='continuation' ? continuation : fork;
  assert.equal(pair.find(r=>r.status==='rejected').reason.code,2);
  assert.deepEqual(await attempt(win,winner),{changed:false,addedEvents:0,events:4,head:winner.head});
  assert.equal(JSON.parse(await cli(db,'compare-handoff',path(loser))).relation,'diverged');
  assert.equal(JSON.parse(await cli(db,'compare-handoff',path('prefix'))).relation,'incoming_behind');
  assert.equal(JSON.parse(await cli(db,'verify-coverage',path('audit'))).verified,true);
  assert.equal(JSON.parse(await cli(db,'verify-coverage','tests/fixtures/shared-target-coverage-v1.json')).verified,true);
  await assert.rejects(()=>cli(db,'verify-coverage',path('late')),{code:2});
  assert.equal(await cli(db,'coverage',earlier),active);
  await cli(clean,'restore',path(win));
  assert.equal(await cli(clean,'backup'),await cli(db,'backup'));
  assert.equal(await cli(db,'backup'),await readFile(path(win),'utf8'));
  assert.equal(await cli(clean,'report','2026-08-21T00:00:00Z'),await cli(db,'report','2026-08-21T00:00:00Z'));
});
