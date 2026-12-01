// Fictional offline desk handoffs. The fork records different observations at the same custody times.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendEvent } from '../web/forecast-ledger.js';
import { syntheticSharedTargetArchive } from './synthetic-shared-target.mjs';

export async function syntheticHandoffArchives() {
  const continuation = await syntheticSharedTargetArchive();
  const events = continuation.events.slice(0,2);
  const prefix = {...continuation,head:events.at(-1).hash,events};
  let fork = prefix;
  for (const event of continuation.events.slice(2)) {
    const row = JSON.parse(event.command.capture);
    const capture = JSON.stringify({...row,price:row.price+1});
    fork = await appendEvent(fork,{...event.command,capture},Date.parse(event.at));
  }
  return {prefix,continuation,fork};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const name = process.argv[2];
  if (process.argv.length !== 3 || !['prefix','continuation','fork'].includes(name)) {
    console.error('Usage: node examples/synthetic-handoff.mjs prefix|continuation|fork');
    process.exitCode = 2;
  } else process.stdout.write(JSON.stringify((await syntheticHandoffArchives())[name]));
}
