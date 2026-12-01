// Fictional fixed-cohort evaluation with a later nonmember and a withdrawn score.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendEvent, emptyLedger } from '../web/forecast-ledger.js';
import { timestamp } from '../web/packet-validate.js';
import { validationReceipt } from '../web/packet-receipts.js';
import { syntheticSharedTargetArchive } from './synthetic-shared-target.mjs';

export const syntheticStudyPlan = {id:'closing-pair',question:'How did these two fictional 12-hour forecasts score?',
  horizon:'12h',members:['study-bear','study-bull']};
const time = hhmm=>Date.parse('2026-08-20T'+hhmm+':00Z');

export async function syntheticStudyArchive() {
  const base = await syntheticSharedTargetArchive();
  let ledger = emptyLedger();
  for (const [i,id] of syntheticStudyPlan.members.entries()) {
    ledger = await appendEvent(ledger,{...base.events[i].command,id},Date.parse(base.events[i].at));
  }
  ledger = await appendEvent(ledger,{type:'seal-study',...syntheticStudyPlan},time('10:00'));
  const packet = structuredClone(base.events[0].command.packet);
  packet.asset.symbol = 'OUTSIDE';
  const receipt = await validationReceipt(packet,time('10:30'));
  ledger = await appendEvent(ledger,{type:'register',id:'outside',packet,receipt},time('10:30'));
  const worksheet = JSON.parse(base.events[2].command.capture);
  let second;
  for (const [id,when,symbol] of [['study-bear','21:15',worksheet.symbol],['outside','21:30','OUTSIDE'],['study-bull','22:00',worksheet.symbol]]) {
    const capture = JSON.stringify({...worksheet,symbol,price:90,sourceUrl:'https://example.com/synthetic-study/'+id});
    ledger = await appendEvent(ledger,{type:'observe',id,horizon:'12h',capture},time(when));
    if (id === 'study-bull') second = createHash('sha256').update(capture).digest('hex');
  }
  return appendEvent(ledger,{type:'withdraw',id:'study-bull',horizon:'12h',observationId:second,
    reason:'Fictional source retracts its observation.'},time('23:00'));
}

// A fresh fictional prefix lets an operator exercise the normal seal command now.
export async function openCandidates(now,members=syntheticStudyPlan.members) {
  const base = await syntheticSharedTargetArchive();
  const delta = now-time('10:00');
  let ledger = emptyLedger();
  for (const [i,id] of members.entries()) {
    const original = base.events[i];
    const at = Date.parse(original.at)+delta;
    const packet = JSON.parse(JSON.stringify(original.command.packet,(_,value)=>
      typeof value === 'string' && timestamp(value) !== null ? new Date(timestamp(value)+delta).toISOString() : value));
    const receipt = await validationReceipt(packet,at);
    ledger = await appendEvent(ledger,{type:'register',id,packet,receipt},at);
  }
  return ledger;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] ?? 'ledger';
  if (process.argv.length > 3 || !['ledger','plan','open-register'].includes(mode)) {
    console.error('Usage: node examples/synthetic-study.mjs [ledger|plan|open-register]');
    process.exitCode = 2;
  } else {
    const value = mode === 'open-register' ? await openCandidates(Date.now()) :
      mode === 'plan' ? syntheticStudyPlan : await syntheticStudyArchive();
    process.stdout.write(JSON.stringify(value));
  }
}
