import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {validationReceipt} from '../web/packet-receipts.js';
import {score,template,scoreProbabilities} from '../tools/score-outcomes.mjs';
const packet=JSON.parse(await readFile(new URL('../examples/demo-packet.json',import.meta.url)));
const time='2026-08-30T00:00:00Z', receipt=await validationReceipt(packet,Date.parse('2026-08-20T09:30:00Z'));
function filled(r=receipt) {const x=template(packet,r);Object.assign(x.observations[0],{price:94,capturedAt:'2026-08-20T22:00:00Z',sourceUrl:'https://example.com/close',captureSha256:'f'.repeat(64)});return x;}
test('original cutoffs, exact boundary and unknowns',async()=>{
  const s=await score(packet,receipt,filled(),time);assert.equal(s.scoredHorizons,1);const row=s.horizons[0];assert.equal(row.outcome,'Base');assert.equal(row.brier,0.375);assert.equal(row.rankedProbabilityScore,0.0625);assert.equal(row.logLossNats,Math.log(2));
  assert.ok(row.brierImprovementVsUniform>0);assert.equal(s.horizons[1].state,'observation_unavailable');
});
test('future capture and immature horizons reveal no later price',async()=>{
  const s=await score(packet,receipt,filled(),'2026-08-20T21:30:00Z');assert.equal(s.horizons[0].state,'observation_unavailable');assert.equal(s.horizons[0].observedPrice,undefined);assert.equal(s.horizons[1].state,'not_matured');
});
test('hindsight receipts do not score previously matured horizons',async()=>{
  const r=await validationReceipt(packet,Date.parse('2026-08-21T03:00:00Z'));
  const s=await score(packet,r,filled(r),time);assert.equal(s.horizons[0].state,'no_pre_outcome_receipt');
});
test('strict identity, provenance, duplicate, price and timestamp guards',async()=>{
  for(const modify of [x=>x.symbol='BAD',x=>x.venue='Another venue',x=>x.packetSha256='',x=>x.kind='live',x=>x.observations.push(x.observations[0]),x=>x.observations[0].observedAt=time,x=>x.observations[0].captureSha256='',x=>x.observations[0].price=-1,x=>x.observations[0].sourceUrl='file:///tmp/data']){
    const x=filled();modify(x);await assert.rejects(()=>score(packet,receipt,x,time));}
  await assert.rejects(()=>score({...packet,thesis:'Changed.'},receipt,filled(),time));
});
test('perfect prediction, uniform and impossible outcome scores',()=>{
 assert.equal(scoreProbabilities([1,0,0],0).brier,0);assert.ok(Math.abs(scoreProbabilities([1/3,1/3,1/3],0).brierImprovementVsUniform)<1e-14);
 const impossible=scoreProbabilities([0,0,1],0);assert.equal(impossible.brier,2);assert.equal(impossible.rankedProbabilityScore,1);assert.equal(impossible.logLossNats,null);assert.ok(impossible.infiniteLogLoss);
});
test('documented CLI workflow produces a worksheet and a usable scorecard',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'score-cli-'));
 try{const a=join(dir,'p.json'),b=join(dir,'r.json'),c=join(dir,'o.json');await Promise.all([[a,packet],[b,receipt],[c,filled()]].map(([p,v])=>writeFile(p,JSON.stringify(v))));
 const run=(...args)=>spawnSync(process.execPath,['tools/score-outcomes.mjs',a,b,...args],{cwd:new URL('..',import.meta.url),encoding:'utf8'});
 const t=run('--template');assert.equal(t.status,0,t.stderr);assert.equal(JSON.parse(t.stdout).observations.length,4);const v=run(c,'--as-of',time);assert.equal(v.status,0,v.stderr);assert.equal(JSON.parse(v.stdout).scoredHorizons,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
