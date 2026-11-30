// Two fictional instruments and one delayed outcome demonstrate selection in a scored-only cohort.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyLedger, appendEvent } from '../web/forecast-ledger.js';
import { validationReceipt } from '../web/packet-receipts.js';

export async function syntheticCoverageArchive() {
  const base = JSON.parse(await readFile(new URL('./demo-packet.json',import.meta.url)));
  let ledger = emptyLedger();
  const start = Date.parse('2026-08-20T09:30:00Z');
  for (const [i,symbol] of ['SYN-A','SYN-B'].entries()) {
    const packet = structuredClone(base);
    packet.asset.symbol = symbol;
    packet.asset.name = 'Synthetic coverage case '+symbol;
    packet.horizons[0].scenarios.forEach((s,n) => {s.probability = n === 0 ? 100 : 0;});
    const receipt = await validationReceipt(packet,start+i);
    ledger = await appendEvent(ledger,{type:'register',id:symbol,packet,receipt},start+i);
  }
  const end = Date.parse(base.horizons[0].endAt);
  for (const [i,symbol] of ['SYN-A','SYN-B'].entries()) {
    const capture = JSON.stringify({symbol,quoteCurrency:base.asset.quoteCurrency,venue:base.asset.venue,
      observedAt:base.horizons[0].endAt,capturedAt:new Date(end+60000).toISOString(),
      price:i === 0 ? 90 : 110,sourceUrl:'https://example.com/synthetic/'+symbol});
    ledger = await appendEvent(ledger,{type:'observe',id:symbol,horizon:'12h',capture},end+(i+1)*3600000);
  }
  return ledger;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(await syntheticCoverageArchive()));
}
