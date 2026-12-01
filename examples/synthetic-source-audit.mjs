// Synthetic worksheet readback and correction. Both versions retain the same local tape.
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendEvent, emptyLedger } from '../web/forecast-ledger.js';
import { syntheticSharedTargetArchive } from './synthetic-shared-target.mjs';

export async function syntheticSourceExample() {
  const base = await syntheticSharedTargetArchive();
  const registration = base.events[0], source = base.events[2].command;
  const worksheet = JSON.parse(source.capture);
  const {symbol,venue,quoteCurrency} = worksheet;
  const row = {symbol,venue,quoteCurrency,observedAt:'2026-08-20T17:00:00-04:00',price:110};
  const tape = {format:'crypto-research-quote-tape.v1',observations:[
    {...row,venue:'Another fictional venue',price:90},row,{...row,observedAt:worksheet.observedAt},
  ]};
  const artifact = Buffer.from(JSON.stringify(tape)).toString('base64');
  let ledger = await appendEvent(emptyLedger(),registration.command,Date.parse(registration.at));
  const at = time=>Date.parse('2026-08-20T'+time+':00Z');
  ledger = await appendEvent(ledger,{...source,artifact},at('21:30'));
  const observationId = createHash('sha256').update(source.capture).digest('hex');
  ledger = await appendEvent(ledger,{type:'withdraw',id:source.id,horizon:source.horizon,observationId,
    reason:'The retained tape has a different close for the registered venue.'},at('22:30'));
  ledger = await appendEvent(ledger,{...source,artifact,capture:JSON.stringify({...worksheet,price:110})},at('22:45'));
  return {ledger,tape};
}
export async function syntheticSourceArchive() { return (await syntheticSourceExample()).ledger; }

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const choice = process.argv[2] ?? 'ledger';
  if (process.argv.length > 3 || !['ledger','tape'].includes(choice)) {
    console.error('Usage: node examples/synthetic-source-audit.mjs [ledger|tape]');
    process.exitCode = 2;
  } else process.stdout.write(JSON.stringify((await syntheticSourceExample())[choice]));
}
