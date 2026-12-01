// Fictional receipts with competing source priority and a later withdrawal.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendEvent, emptyLedger } from '../web/forecast-ledger.js';

export const syntheticResolutionPlan = {
  definition:'Use the fictional venue closing print at the registered instant.',
  primaryUrl:'https://example.com/fictional-capture-1',reserveUrl:'https://example.com/fictional-capture-2',
  deadline:'2026-08-20T21:10:00.000Z',
};

export async function syntheticResolutionArchive() {
  const base = JSON.parse(await readFile(new URL('./synthetic-register.json',import.meta.url),'utf8'));
  const [registration,primary,reserve] = base.events;
  let ledger = await appendEvent(emptyLedger(),registration.command,Date.parse(registration.at));
  const id = registration.command.id, horizon = '12h';
  const at = time=>Date.parse('2026-08-20T'+time+':00Z');
  ledger = await appendEvent(ledger,{type:'plan-resolution',id,horizon,...syntheticResolutionPlan},at('10:00'));
  ledger = await appendEvent(ledger,reserve.command,at('21:02'));
  // The local artifact contradicts the primary worksheet's 94, surfacing a readback exception.
  const worksheet = JSON.parse(primary.command.capture);
  const {symbol,venue,quoteCurrency,observedAt} = worksheet;
  const tape = {format:'crypto-research-quote-tape.v1',observations:[{symbol,venue,quoteCurrency,observedAt,price:95}]};
  const artifact = Buffer.from(JSON.stringify(tape)).toString('base64');
  ledger = await appendEvent(ledger,{...primary.command,artifact},at('21:06'));
  ledger = await appendEvent(ledger,{...primary.command,capture:JSON.stringify({...worksheet,price:110})},at('21:10'));
  const observationId = createHash('sha256').update(primary.command.capture).digest('hex');
  return appendEvent(ledger,{type:'withdraw',id,horizon,observationId,reason:'The primary worksheet differs from its retained tape.'},at('22:00'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = process.argv[2] ?? 'ledger';
  if (process.argv.length > 3 || !['ledger','plan'].includes(mode)) {
    console.error('Usage: node examples/synthetic-resolution.mjs [ledger|plan]');
    process.exitCode = 2;
  } else process.stdout.write(JSON.stringify(mode === 'ledger' ? await syntheticResolutionArchive() : syntheticResolutionPlan));
}
