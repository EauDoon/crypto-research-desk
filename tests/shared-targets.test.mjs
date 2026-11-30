import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { syntheticSharedTargetArchive } from '../examples/synthetic-shared-target.mjs';
import { syntheticRevisionArchive } from '../examples/synthetic-revisions.mjs';
import { emptyLedger, appendEvent, report } from '../web/forecast-ledger.js';
import { validationReceipt } from '../web/packet-receipts.js';
import { coverageAudit, verifyCoverage } from '../web/forecast-coverage.js';

const fixture = await syntheticSharedTargetArchive();
const template = fixture.events[0].command.packet;
const start = Date.parse(fixture.events[0].at);
const time = hhmm => '2026-08-20T' + hhmm + ':00Z';
const groupAt = async (ledger,asOf) => (await coverageAudit(ledger,asOf)).groups.find(g=>g.horizon==='12h');
const range = result => [result.lowerMeanBrier,result.upperMeanBrier];
async function register(ledger,id,modify) {
  const packet = structuredClone(template);
  modify(packet);
  const at = start + ledger.events.length;
  const receipt = await validationReceipt(packet,at);
  return appendEvent(ledger,{type:'register',id,packet,receipt},at);
}

test('opposing missing forecasts have jointly attainable losses; a settled price never supplies the missing receipt',async()=>{
  const early = await groupAt(fixture,time('22:00'));
  assert.deepEqual(range(early),[0,2]);
  assert.deepEqual(range(early.sharedTargets),[1,2]);
  assert.equal(early.sharedTargets.comparison,'above_uniform');
  const [target] = early.sharedTargets.targets;
  assert.deepEqual([target.caseIds,target.lowerWitnessPrice,target.upperWitnessPrice],[['demo-bear','demo-bull'],0,94]);
  assert.deepEqual([target.status,target.missing,target.observedPrices],['free_price',2,[]]);

  const anchored = await groupAt(fixture,time('23:00'));
  assert.deepEqual(range(anchored.sharedTargets),[1,1]);
  assert.deepEqual([anchored.scored,anchored.missing,anchored.observedMeanBrier],[1,1,0]);
  const [only] = anchored.sharedTargets.targets;
  assert.deepEqual([only.status,only.lowerWitnessPrice,only.upperWitnessPrice,only.observedPrices],['observed_price',90,90,[90]]);

  const next = await groupAt(fixture,time('23:30'));
  assert.deepEqual(range(next),[0,0]); // Each case has separate evidence supporting its own call.
  assert.deepEqual(range(next.sharedTargets),[null,null]);
  assert.deepEqual([next.sharedTargets.status,next.sharedTargets.targets[0].observedPrices],['inconsistent_evidence',[90,110]]);
  assert.equal(next.sharedTargets.targets[0].lowerWitnessPrice,null);
});

test('a disputed case supplies no price; withdrawal changes current consistency and preserves earlier replay',async()=>{
  const historical = await coverageAudit(fixture,time('23:30'));
  const capture90 = fixture.events[2].command.capture;
  let ledger = await appendEvent(fixture,{type:'observe',id:'demo-bull',horizon:'12h',capture:capture90},Date.parse(time('23:35')));
  const disputed = await groupAt(ledger,time('23:35'));
  assert.deepEqual([disputed.scored,disputed.missing,disputed.sharedTargets.targets[0].observedPrices],[1,1,[90]]);
  const audit = await report(ledger,time('23:35'));
  const obs = audit.forecasts.find(f=>f.id==='demo-bear').horizons[0].observations[0];
  ledger = await appendEvent(ledger,{type:'withdraw',id:'demo-bear',horizon:'12h',observationId:obs.id,reason:'Fictional source correction.'},Date.parse(time('23:40')));
  assert.equal((await groupAt(ledger,time('23:40'))).sharedTargets.targets[0].status,'free_price');
  assert.equal((await verifyCoverage(ledger,historical)).verified,true);
});

test('independent price grid reconstructs half-open narrow-bin extrema and weights separate targets by original case count',async()=>{
  const configs = [
    {bounds:[99.99,100.02],p:[15.21,80.12,4.67]},
    {bounds:[100.01,101],p:[85,10,5]},
    {bounds:[96,102],p:[20,30,50],venue:'Second synthetic venue'},
  ];
  let ledger = emptyLedger();
  for (const [i,{bounds,p,venue}] of configs.entries()) {
    ledger=await register(ledger,'grid-'+i,packet=>{
      if (venue) packet.asset.venue=venue;
      if (i===1) packet.horizons[0].endAt='2026-08-20T17:00:00-04:00';
      packet.horizons[0].scenarios.forEach((s,j)=>{
        s.lower=[0,...bounds][j];s.upper=[...bounds,null][j];s.probability=p[j];
      });
    });
  }
  const result = (await groupAt(ledger,time('22:00'))).sharedTargets;
  assert.equal(result.targetCount,2);
  // This oracle uses integer hundredths as actual prices, not a sweep of transition deltas.
  const loss=(config,price)=>{
    const category = Number(price>=config.bounds[0])+Number(price>=config.bounds[1]);
    return config.p.reduce((sum,p,j)=>sum+(p/100-Number(j===category))**2,0);
  };
  const minmax=[];
  for(const [i,subset] of [[configs[0],configs[1]],[configs[2]]].entries()){
    const mean=price=>subset.reduce((sum,c)=>sum+loss(c,price),0)/subset.length;
    const grid=Array.from({length:10501},(_,cent)=>mean(cent/100));
    const expected=[Math.min(...grid),Math.max(...grid)];
    const target=result.targets[i];
    for(const [j,price] of [target.lowerWitnessPrice,target.upperWitnessPrice].entries()){
      assert.ok(Math.abs(expected[j]-range(target)[j])<1e-12);
      assert.ok(Math.abs(mean(price)-expected[j])<1e-12);
      assert.equal(price,grid.indexOf(expected[j])/100);
    }
    minmax.push(expected);
  }
  for(const j of [0,1]) assert.ok(Math.abs(range(result)[j]-(2*minmax[0][j]+minmax[1][j])/3)<1e-12);
  assert.equal(result.targets[0].endAt,'2026-08-20T21:00:00.000Z');
});

test('a conflicting target withholds its group mean while retaining a separate venue result',async()=>{
  const first=fixture.events.slice(0,2);
  let ledger={...fixture,events:first,head:first.at(-1).hash};
  ledger=await register(ledger,'other-venue',p=>{p.asset.venue='Other venue';});
  for(const event of fixture.events.slice(2)) ledger=await appendEvent(ledger,event.command,Date.parse(event.at));
  const group=await groupAt(ledger,time('23:30'));
  assert.deepEqual(range(group.sharedTargets),[null,null]);
  assert.deepEqual(group.sharedTargets.targets.map(t=>[t.status,...range(t)]),[
    ['inconsistent_evidence',null,null],['free_price',0,2],
  ]);
  assert.deepEqual(range(group),[0,2/3]);
});

test('symbol, source venue, quote and actual end distinguish targets; successors and immature rows never enter target membership',async()=>{
  const edits=[()=>{},p=>{p.asset.symbol='OTHER';},p=>{p.asset.venue='Other venue';},p=>{p.asset.quoteCurrency='EUR';},p=>{
    const plusMinute = at=>new Date(Date.parse(at)+60000).toISOString();
    p.reference.capturedAt=plusMinute(p.reference.capturedAt);
    p.horizons.forEach(h=>{h.endAt=plusMinute(h.endAt);});
  }];
  let ledger=emptyLedger();
  for (const [i,edit] of edits.entries()) ledger=await register(ledger,'separate-'+i,edit);
  const result=await groupAt(ledger,time('22:00'));
  assert.equal(result.sharedTargets.targetCount,5);
  assert.ok(result.sharedTargets.targets.every(t=>t.caseIds.length===1));
  const early=await groupAt(ledger,time('10:00'));
  assert.deepEqual([early.sharedTargets.status,early.sharedTargets.targets,range(early.sharedTargets)],['no_eligible_cases',[],[null,null]]);
  const revisions=await coverageAudit(await syntheticRevisionArchive(),'2026-08-23T23:00:00Z');
  assert.deepEqual([...new Set(revisions.groups.flatMap(g=>g.sharedTargets.targets.flatMap(t=>t.caseIds)))],['demo-original']);
});

test('old genuine v1 handoff and new report verify through growth; falsified witnesses and target membership fail replay',async()=>{
  const old=JSON.parse(await readFile(new URL('./fixtures/shared-target-coverage-v1.json',import.meta.url)));
  assert.equal(old.format,'crypto-research-coverage.v1');
  assert.equal((await verifyCoverage(fixture,old)).eventCount,2);
  const current=await coverageAudit(fixture,time('22:00'));
  assert.equal(current.format,'crypto-research-coverage.v2');
  assert.equal((await verifyCoverage(fixture,current)).head,old.head);
  for(const change of [g=>g.targets[0].upperWitnessPrice=93,g=>g.targets[0].caseIds.pop(),g=>g.lowerMeanBrier=0]){
    const changed=structuredClone(current);change(changed.groups[0].sharedTargets);
    await assert.rejects(()=>verifyCoverage(fixture,changed),/recomputed/);
  }
  const counterfeit=structuredClone(old);counterfeit.groups[0].sharedTargets={};
  await assert.rejects(()=>verifyCoverage(fixture,counterfeit),/recomputed/);
});
