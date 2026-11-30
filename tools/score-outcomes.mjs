// Retrospective research only. No connections, real-time quotes, orders or portfolio sizing.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_JSON_INPUT_BYTES } from '../web/packet-constants.js';
import { timestamp } from '../web/packet-validate.js';
import { verifyReceipt } from '../web/packet-receipts.js';
import { readJsonFile, assertSupportedNode } from './runtime.mjs';
import { score, template } from '../web/packet-outcomes.js';
export { score, template, scoreProbabilities } from '../web/packet-outcomes.js';

function requireValue(ok, message) { if (!ok) throw new Error(message); }
const usage='node tools/score-outcomes.mjs PACKET.json RECEIPT.json --template | PACKET.json RECEIPT.json OUTCOMES.json [--as-of TIMESTAMP]';
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try {
    assertSupportedNode();
    const a=process.argv.slice(2);
    if(a.length===1 && ['-h','--help'].includes(a[0])) console.log(usage);
    else {
      requireValue((a.length===3 || (a.length===5 && a[3]==='--as-of' && a[2]!=='--template')) && a.slice(0,2).every(k=>!k.startsWith('-')),usage);
      const packet=await readJsonFile(a[0],MAX_JSON_INPUT_BYTES),receipt=await readJsonFile(a[1],65536);
      const now=new Date(), at=a[4]??now.toISOString();
      requireValue(timestamp(at)!==null && timestamp(at)<=now.getTime(),'Invalid or future evaluation cutoff.');
      if(a[2]==='--template'){
        const v=await verifyReceipt(JSON.stringify(receipt),packet,now.getTime());
        requireValue(v.digestMatches&&v.recordMatches&&receipt.chartEligible,'Use a matching chart-eligible receipt.');
        console.log(JSON.stringify(template(packet,receipt),null,2));
      } else console.log(JSON.stringify(await score(packet,receipt,await readJsonFile(a[2],65536),at),null,2));
    }
  } catch(e) { console.error('Cannot score outcomes: '+e.message);process.exitCode=2; }
}
