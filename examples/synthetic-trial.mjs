// Two opposing original forecasts and a correction to a common synthetic close.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendEvent, emptyLedger } from '../web/forecast-ledger.js';
import { openCandidates } from './synthetic-study.mjs';
import { syntheticSharedTargetArchive } from './synthetic-shared-target.mjs';

export const syntheticTrialPlan = {id:'closing-trial',question:'Which fictional forecast has lower loss on the same close?',
  horizon:'12h',pairs:[{reference:'demo-bear',challenger:'demo-bull'}]};

export async function syntheticTrialArchive() {
  const base = await syntheticSharedTargetArchive();
  let ledger = emptyLedger();
  for (const e of base.events.slice(0,2)) ledger = await appendEvent(ledger,e.command,Date.parse(e.at));
  const at = time=>Date.parse('2026-08-20T'+time+':00Z');
  ledger = await appendEvent(ledger,{type:'seal-trial',...syntheticTrialPlan},at('10:00'));
  const [reference,challenger] = base.events.slice(2).map(e=>e.command);
  ledger = await appendEvent(ledger,reference,at('21:05'));
  ledger = await appendEvent(ledger,challenger,at('21:15'));
  const withdraw = (capture,reason)=>({type:'withdraw',id:challenger.id,horizon:'12h',
    observationId:createHash('sha256').update(capture).digest('hex'),reason});
  ledger = await appendEvent(ledger,withdraw(challenger.capture,'Fictional close correction.'),at('21:50'));
  const corrected = JSON.stringify({...JSON.parse(challenger.capture),price:90});
  ledger = await appendEvent(ledger,{...challenger,capture:corrected},at('22:00'));
  return appendEvent(ledger,withdraw(corrected,'Corrected worksheet withdrawn for review.'),at('23:00'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] ?? 'ledger';
  if (process.argv.length > 3 || !['ledger','plan','open-register'].includes(mode)) {
    console.error('Usage: node examples/synthetic-trial.mjs [ledger|plan|open-register]');
    process.exitCode = 2;
  } else {
    const {reference,challenger} = syntheticTrialPlan.pairs[0];
    const value = mode === 'open-register' ? await openCandidates(Date.now(),[reference,challenger]) :
      mode === 'plan' ? syntheticTrialPlan : await syntheticTrialArchive();
    process.stdout.write(JSON.stringify(value));
  }
}
