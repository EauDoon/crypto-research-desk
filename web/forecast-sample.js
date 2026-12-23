import { appendEvent, emptyLedger, report } from './forecast-ledger.js';
import { validationReceipt } from './packet-receipts.js';
import { examplePacket } from './example.js';
import { timestamp } from './packet-validate.js';

// A fictional register for the sample view. It is dated from the clock that
// opens it, so two horizons have closed, two are still open and every section
// of the page has something to show. Nothing here is a market observation.
const MINUTE = 60000, HOUR = 60 * MINUTE;
const base64 = text => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

function shiftedPacket(start, change) {
  const original = examplePacket();
  const delta = start - timestamp(original.reference.capturedAt);
  const packet = JSON.parse(JSON.stringify(original, (_, value) =>
    typeof value === 'string' && timestamp(value) !== null ? new Date(timestamp(value) + delta).toISOString() : value));
  packet.method.sourceWindow = 'Synthetic observations dated from the opening of this sample.';
  change?.(packet);
  return packet;
}

export async function sampleLedger(now = Date.now()) {
  const start = Math.floor((now - 30 * HOUR) / MINUTE) * MINUTE;
  let ledger = emptyLedger();
  const add = async (command, at) => { ledger = await appendEvent(ledger, command, at); };
  const register = async (id, at, change) => {
    const packet = shiftedPacket(start, change);
    await add({ type: 'register', id, packet, receipt: await validationReceipt(packet, at) }, at);
    return packet;
  };
  const probabilities = (packet, rows) => rows.forEach((row, index) =>
    packet.horizons[index].scenarios.forEach((scenario, position) => { scenario.probability = row[position]; }));
  const reference = await register('sample-reference', start + 30 * MINUTE);
  await register('sample-challenger', start + 35 * MINUTE, packet =>
    probabilities(packet, [[15, 70, 15], [20, 40, 40], [30, 30, 40], [30, 30, 40]]));
  await register('sample-unobserved', start + 40 * MINUTE, packet => {
    packet.asset.symbol = 'DEMO2';
    packet.asset.name = 'Second demonstration asset';
  });
  await add({ type: 'seal-study', id: 'sample-study', question: 'How did these fictional 12-hour forecasts score?',
    horizon: '12h', members: ['sample-reference', 'sample-challenger', 'sample-unobserved'] }, start + HOUR);
  await add({ type: 'seal-trial', id: 'sample-trial', question: 'Which fictional forecast had the lower 12-hour loss?',
    horizon: '12h', pairs: [{ reference: 'sample-reference', challenger: 'sample-challenger' }] }, start + 65 * MINUTE);

  const observe = (id, horizon, price, source, at) => {
    const { symbol, quoteCurrency, venue } = reference.asset;
    const observedAt = reference.horizons.find(item => item.id === horizon).endAt;
    const tape = { format: 'crypto-research-quote-tape.v1', observations: [{ symbol, venue, quoteCurrency, observedAt, price }] };
    return add({ type: 'observe', id, horizon, artifact: base64(JSON.stringify(tape)),
      capture: JSON.stringify({ symbol, quoteCurrency, venue, observedAt, capturedAt: new Date(at - MINUTE).toISOString(),
        price, sourceUrl: 'https://example.com/sample-tape/' + source }) }, at);
  };
  const first = start + 12 * HOUR, second = start + 24 * HOUR;
  await observe('sample-reference', '12h', 103, 'close-12h', first + 10 * MINUTE);
  await observe('sample-challenger', '12h', 103, 'close-12h', first + 12 * MINUTE);
  await observe('sample-reference', '24h', 114, 'close-24h', second + 5 * MINUTE);
  // Two prices for one close leave the challenger's horizon disputed until someone decides.
  await observe('sample-challenger', '24h', 114, 'close-24h', second + 6 * MINUTE);
  await observe('sample-challenger', '24h', 111, 'other-close-24h', second + 8 * MINUTE);
  await add({ type: 'review', id: 'sample-reference', reviewer: 'Example reviewer',
    lesson: 'The 24-hour bull case arrived before the activity data did.',
    followUp: 'Add a second primary source for network activity.' }, second + 30 * MINUTE);
  const [task] = (await report(ledger, new Date(second + 31 * MINUTE).toISOString())).followUps;
  await add({ type: 'assign', id: 'sample-reference', reviewSeq: task.reviewSeq, actor: 'Example reviewer',
    owner: 'Example researcher', dueAt: new Date(start + 72 * HOUR).toISOString(),
    note: 'Fictional assignment for the sample register.' }, second + 40 * MINUTE);
  return ledger;
}
