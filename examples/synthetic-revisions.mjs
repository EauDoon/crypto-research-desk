// Fictional archived event times for replaying a before/after revision comparison.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { emptyLedger, appendEvent } from '../web/forecast-ledger.js';
import { validationReceipt } from '../web/packet-receipts.js';

export async function syntheticRevisionArchive() {
  const packet = JSON.parse(await readFile(new URL('./demo-packet.json',import.meta.url)));
  const hour = 3600000, reference = Date.parse(packet.reference.capturedAt);
  const iso = t => new Date(t).toISOString();
  const receipt = await validationReceipt(packet,reference+hour/2);
  const original = 'demo-original', successor = 'demo-revision';
  let ledger = await appendEvent(emptyLedger(),{type:'register',id:original,packet,receipt},reference+hour/2);
  ledger = await appendEvent(ledger,{type:'review',id:original,reviewer:'Fixture reviewer',lesson:'First horizon matured.',
    followUp:'Retain evidence for the next boundary.'},reference+12*hour+1);
  const updated = structuredClone(packet);
  updated.reference.capturedAt = iso(reference+12*hour);
  updated.riskReview.reviewedAt = iso(reference+12*hour+60000);
  updated.horizons.forEach((h,i) => {h.endAt = iso(Date.parse(packet.horizons[i].endAt)+12*hour);});
  updated.horizons[0].scenarios = structuredClone(packet.horizons[1].scenarios);
  updated.horizons[0].scenarios[0].probability -= 5;
  updated.horizons[0].scenarios[1].probability += 5;
  const revisionAt = reference+13*hour;
  ledger = await appendEvent(ledger,{type:'supersede',id:successor,predecessorId:original,packet:updated,
    receipt:await validationReceipt(updated,revisionAt),reason:'Updated fictional probabilities after the original 12-hour boundary.'},revisionAt);

  const end = reference+24*hour;
  for (const [id,horizon,hoursAfterEnd] of [[original,'24h',1],[successor,'12h',2]]) {
    const capture = JSON.stringify({symbol:packet.asset.symbol,venue:packet.asset.venue,quoteCurrency:packet.asset.quoteCurrency,
      observedAt:iso(end),capturedAt:iso(end+60000),price:100,sourceUrl:'https://example.com/'+id});
    ledger = await appendEvent(ledger,{type:'observe',id,horizon,capture},end+hoursAfterEnd*hour);
  }
  return ledger;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(JSON.stringify(await syntheticRevisionArchive()));
}
