// A retrospective closes on a worksheet whose price differs from its tape.
// The later correction supplies the score but never replaces the closure link.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendEvent,emptyLedger } from '../web/forecast-ledger.js';
import { syntheticSourceArchive } from './synthetic-source-audit.mjs';

export async function syntheticClosureArchive() {
  const base = await syntheticSourceArchive();
  const [registration,observation,withdrawal,correction] = base.events;
  let ledger = emptyLedger();
  for (const e of [registration,observation]) ledger = await appendEvent(ledger,e.command,Date.parse(e.at));
  const id = registration.command.id;
  const at = hm => Date.parse('2026-08-20T'+hm+':00Z');
  ledger = await appendEvent(ledger,{type:'review',id,reviewer:'Fixture reviewer',lesson:'Verify the original close.',
    followUp:'Check the retained closing print.'},at('21:35'));
  const observationId = createHash('sha256').update(observation.command.capture).digest('hex');
  ledger = await appendEvent(ledger,{type:'close',id,reviewSeq:3,actor:'Fixture reviewer',note:'Filed the worksheet.',
    horizon:'12h',observationId},at('21:40'));
  for (const e of [withdrawal,correction]) ledger = await appendEvent(ledger,e.command,Date.parse(e.at));
  return ledger;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(await syntheticClosureArchive()));
}
