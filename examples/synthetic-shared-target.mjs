// Fictional target with opposing forecasts followed by two conflicting retained outcomes.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyLedger, appendEvent } from '../web/forecast-ledger.js';
import { validationReceipt } from '../web/packet-receipts.js';

export async function syntheticSharedTargetArchive() {
  const base = JSON.parse(await readFile(new URL('./demo-packet.json',import.meta.url)));
  const cases = [['demo-bear',0,90],['demo-bull',2,110]];
  const start = Date.parse('2026-08-20T09:30:00Z');
  const end = Date.parse(base.horizons[0].endAt);
  let ledger = emptyLedger();
  for (const [i,[id,category]] of cases.entries()) {
    const packet = structuredClone(base);
    packet.horizons[0].scenarios.forEach((s,index) => {s.probability = index === category ? 100 : 0;});
    const receipt = await validationReceipt(packet,start+i);
    ledger = await appendEvent(ledger,{type:'register',id,packet,receipt},start+i);
  }
  for (const [i,[id,,price]] of cases.entries()) {
    const capture = JSON.stringify({symbol:base.asset.symbol,quoteCurrency:base.asset.quoteCurrency,venue:base.asset.venue,
      observedAt:base.horizons[0].endAt,capturedAt:new Date(end+60000).toISOString(),
      price,sourceUrl:'https://example.com/fictional-shared-target/'+id});
    ledger = await appendEvent(ledger,{type:'observe',id,horizon:'12h',capture},end+(2+i/2)*3600000);
  }
  return ledger;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(await syntheticSharedTargetArchive()));
}
