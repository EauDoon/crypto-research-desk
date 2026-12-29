import { readFile } from 'node:fs/promises';
import { test, expect, gotoOnce, checkAccessibility, reveal } from './harness.mjs';
import { emptyLedger, appendEvent } from '../../web/forecast-ledger.js';
import { syntheticHandoffArchives } from '../../examples/synthetic-handoff.mjs';
import { syntheticResolutionArchive } from '../../examples/synthetic-resolution.mjs';
import { syntheticTrialArchive, syntheticTrialPlan } from '../../examples/synthetic-trial.mjs';
import { syntheticStudyArchive, syntheticStudyPlan } from '../../examples/synthetic-study.mjs';
import { syntheticSourceArchive } from '../../examples/synthetic-source-audit.mjs';
import { syntheticClosureArchive } from '../../examples/synthetic-closure.mjs';
import { syntheticSharedTargetArchive } from '../../examples/synthetic-shared-target.mjs';
import { examplePacket } from '../../web/example.js';
import { validationReceipt } from '../../web/packet-receipts.js';

const freeze = '2026-08-20T09:30:00Z';
const observed = '2026-08-20T22:00:00Z';
const final = '2026-08-28T10:00:00Z';
const jsonFile = (name, text) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) });

async function download(page, name) {
  const incoming = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  const file = await incoming;
  return readFile(await file.path());
}

async function openRegister(page, time = freeze) {
  await page.clock.setFixedTime(new Date(time));
  await gotoOnce(page, '/registry.html');
  await expect(page.getByRole('status')).toHaveText('Local register ready.');
}

test('register a workbench bundle, retain and challenge observations, replay a review and recover the register', async ({ page, context, browser }) => {
  test.setTimeout(90000);
  const external = [];
  const pageErrors = [];
  context.on('request', req => {
    const url = new URL(req.url());
    if (/^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1') external.push(req.url());
  });
  context.on('page', child => child.on('pageerror', err => pageErrors.push(err.message)));
  await page.clock.setFixedTime(new Date(freeze));
  await gotoOnce(page);
  await reveal(page, '#export-bundle');
  const bundle = await download(page, 'Export packet bundle');
  const opened = context.waitForEvent('page');
  await page.getByRole('link', { name: /^Register/ }).click();
  const register = await opened;
  await register.clock.setFixedTime(new Date(freeze));
  await expect(register.getByRole('heading', { name: 'Forecast register', exact: true })).toBeVisible();
  await expect(register.getByRole('status')).toHaveText('Local register ready.');
  await register.getByLabel('Forecast ID').fill('fixture-a');
  await register.getByLabel('Packet or bundle JSON').setInputFiles(jsonFile('packet.json', bundle));
  await register.getByRole('button', { name: 'Register forecast', exact: true }).click();
  await expect(register.getByRole('status')).toHaveText('Forecast registered in local storage.');
  await register.reload();
  await expect(register.locator('#queue tbody tr')).toHaveCount(4);
  await expect(register.locator('#horizons')).toContainText('not matured');
  await checkAccessibility(register);
  await register.clock.setFixedTime(new Date(observed));
  await register.getByText('Retain an observation', { exact: true }).click();
  const worksheet = JSON.parse(await download(register, 'Download capture worksheet'));
  expect(worksheet).toMatchObject({ venue: 'Fictional reference venue', symbol: 'DEMO', quoteCurrency: 'USD', price: null });
  const capture = price => JSON.stringify({ ...worksheet, capturedAt: observed, price, sourceUrl: 'https://example.com/fictional-capture' });
  const artifact = Buffer.from([0, 254, 5, 21, 128]);
  await register.getByLabel(/Source artifact/).setInputFiles({ name: 'fixture.bin', mimeType: 'application/octet-stream', buffer: artifact });
  async function retain(price) {
    await register.getByLabel(/Completed capture JSON/).setInputFiles(jsonFile('capture.json', capture(price)));
    await register.getByRole('button', { name: 'Retain capture' }).click();
    await expect(register.getByRole('status')).toHaveText('Observation retained.');
  }
  await retain(94);
  await expect(register.locator('#horizons')).toContainText('0.375');
  expect(await download(register, 'Download source (5 bytes)')).toEqual(artifact);
  const originalName = await register.locator('#captures button').first().innerText();
  expect((await download(register, originalName)).toString()).toBe(capture(94));
  await register.clock.setFixedTime(new Date('2026-08-20T22:01:00Z'));
  await retain(120);
  await expect(register.locator('#horizons')).toContainText('disputed');
  await register.getByText('Resolve or withdraw evidence', { exact: true }).click();
  await register.getByLabel('Decision reason').fill('Original timestamp checked against the retained fixture.');
  await register.getByRole('button', { name: 'Record decision' }).click();
  await expect(register.locator('#horizons')).toContainText('Base');
  await register.clock.setFixedTime(new Date(final));
  await register.getByText('File a retrospective', { exact: true }).click();
  await register.getByLabel('Reviewer alias').fill('Example reviewer');
  await register.getByLabel('Lesson from this forecast').fill('Retain a source for each mature horizon.');
  await register.getByLabel('Follow-up for future research').fill('Review unresolved captures.');
  await register.getByRole('button', { name: 'File review' }).click();
  await expect(register.locator('#reviews')).toContainText('Current');
  await register.getByRole('combobox', { name: 'Decision', exact: true }).selectOption('withdraw');
  await register.getByLabel('Decision reason').fill('Withdraw original observation after review.');
  await register.getByRole('button', { name: 'Record decision' }).click();
  await expect(register.locator('#reviews')).toContainText('Scorecard changed');
  await register.getByLabel(/View as of/).fill(observed);
  await register.getByRole('button', { name: 'Apply cutoff' }).click();
  await expect(register.locator('#horizons')).toContainText('Base');
  await expect(register.locator('#register')).toBeHidden();
  const report = JSON.parse(await download(register, 'Download as-of report'));
  expect(report.forecasts[0].history.map(e => e.type)).toEqual(['register', 'observe']);
  expect(report.forecasts[0].reviews).toEqual([]);
  await register.getByRole('button', { name: 'Show latest' }).click();
  const backup = await download(register, 'Export full backup');
  const restored = await browser.newPage({ baseURL: register.url() });
  try {
    await openRegister(restored, final);
    const corrupted = JSON.parse(backup);
    corrupted.events[1].command.capture += ' ';
    await restored.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('damaged.json', JSON.stringify(corrupted)));
    await restored.getByRole('button', { name: 'Restore backup' }).click();
    await expect(restored.getByRole('alert')).toContainText(/checksum/i);
    await restored.getByLabel(/Register backup JSON/).setInputFiles({ ...jsonFile('powershell.json', ''), buffer: Buffer.from('\uFEFF' + backup, 'utf16le') });
    await restored.getByRole('button', { name: 'Restore backup' }).click();
    await expect(restored.getByRole('alert')).toContainText('Windows PowerShell 5.1');
    await expect(restored.locator('#queue')).toContainText('No forecasts');
    await restored.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('backup.json', backup));
    await restored.getByRole('button', { name: 'Restore backup' }).click();
    await expect(restored.getByRole('status')).toHaveText('Backup verified and restored.');
    await restored.reload();
    await expect(restored.locator('#reviews')).toContainText('Scorecard changed');
    expect(await download(restored, 'Export full backup')).toEqual(backup);
    await restored.setViewportSize({ width: 320, height: 700 });
    expect(await restored.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await restored.close(); }
  expect(external).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('a stale tab cannot replace a concurrent registration with its own', async ({ page, context }) => {
  const stale = await context.newPage();
  try {
    await openRegister(page);
    await openRegister(stale);
    for (const [tab, id] of [[page, 'first'], [stale, 'second']]) {
      const packet = examplePacket();
      packet.preparedBy = id;
      const receipt = await validationReceipt(packet, Date.parse(freeze));
      await tab.getByLabel('Forecast ID').fill(id);
      await tab.getByLabel('Packet or bundle JSON').setInputFiles(jsonFile('packet.json', JSON.stringify(packet)));
      await tab.getByLabel(/Check receipt JSON/).setInputFiles(jsonFile('receipt.json', JSON.stringify(receipt)));
      await tab.getByRole('button', { name: 'Register forecast', exact: true }).click();
      if (tab === page) await expect(tab.getByRole('status')).toHaveText('Forecast registered in local storage.');
    }
    await expect(stale.getByRole('alert')).toContainText('Another tab saved changes');
    await stale.getByRole('button', { name: 'Show latest' }).click();
    await expect(stale.locator('#queue tbody tr')).toHaveCount(4);
    await expect(stale.locator('#forecast option')).toHaveText('first · DEMO');
  } finally { await stale.close(); }
});

async function followUpFixture() {
  let ledger = emptyLedger();
  for (const id of ['case-a', 'case-b']) {
    const packet = examplePacket();
    packet.preparedBy = id;
    const receipt = await validationReceipt(packet, Date.parse(freeze));
    ledger = await appendEvent(ledger, { type: 'register', id, packet, receipt }, Date.parse(freeze));
  }
  const packet = examplePacket();
  const capture = JSON.stringify({ symbol: packet.asset.symbol, venue: packet.asset.venue,
    quoteCurrency: packet.asset.quoteCurrency, observedAt: packet.horizons[0].endAt,
    capturedAt: observed, price: 94, sourceUrl: 'https://example.com/fictional-capture' });
  ledger = await appendEvent(ledger, { type: 'observe', id: 'case-a', horizon: '12h', capture }, Date.parse(observed));
  for (const id of ['case-a', 'case-b']) {
    ledger = await appendEvent(ledger, { type: 'review', id, reviewer: 'Reader',
      lesson: 'Check completeness', followUp: 'Resolve coverage for ' + id }, Date.parse(final));
  }
  return ledger;
}

test('assign a case, close it with local evidence, revisit a withdrawal and replay earlier follow-up states', async ({ page, context }) => {
  test.setTimeout(90000);
  await openRegister(page, final);
  const fixture = await followUpFixture();
  await page.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('older-backup.json', JSON.stringify(fixture)));
  await page.getByRole('button', { name: 'Restore backup' }).click();
  const queue = page.locator('#follow-queue');
  await expect(queue.locator('tbody tr')).toHaveCount(2);
  const selectTask = (tab, caseId) => tab.locator('#follow-queue').getByRole('button', { name: new RegExp(caseId) }).click();
  const save = tab => tab.getByRole('button', { name: 'Save follow-up action' }).click();
  await selectTask(page, 'case-a');
  const snapshot = JSON.parse(await download(page, 'Download filed score snapshot'));
  expect(snapshot.snapshot.find(h => h.horizon === '12h')).toMatchObject({ state: 'scored', outcome: 'Base' });
  expect(snapshot.snapshotSha256).toMatch(/^[a-f0-9]{64}$/);

  const stale = await context.newPage();
  try {
    await openRegister(stale, final);
    await selectTask(stale, 'case-a');
    await page.getByLabel('Operator alias').fill('Reader');
    await page.getByLabel('Assigned owner').fill('Researcher');
    await page.getByLabel(/Due at \(timestamp/).fill('2026-08-29T00:00:00Z');
    await page.getByLabel('Action note').fill('Review capture completeness.');
    await save(page);
    await expect(queue).toContainText('Researcher');

    await stale.getByLabel('Follow-up action').selectOption('close');
    await stale.getByLabel('Operator alias').fill('Second reader');
    await stale.getByLabel('Action note').fill('Stale close attempt.');
    await save(stale);
    await expect(stale.getByRole('alert')).toContainText('Another tab saved changes');
    await stale.getByRole('button', { name: 'Show latest' }).click();
    await expect(stale.locator('#follow-log')).toContainText('Review capture completeness.');
    await expect(stale.locator('#follow-log')).not.toContainText('Stale close attempt.');
  } finally { await stale.close(); }

  await page.clock.setFixedTime(new Date('2026-08-30T00:00:00Z'));
  await page.getByRole('button', { name: 'Show latest' }).click();
  await expect(page.getByRole('status')).toHaveText('Viewing the latest local records.');
  await page.getByLabel('Filter follow-ups').selectOption('overdue');
  await expect(queue.locator('tbody tr')).toHaveCount(1);
  await expect(queue).toContainText('Overdue');
  await selectTask(page, 'case-a');
  await page.getByLabel('Follow-up action').selectOption('close');
  await page.getByLabel('Closure evidence').selectOption({ index: 1 });
  await page.getByLabel('Action note').fill('Confirm the retained venue observation.');
  await save(page);
  await expect(queue).toContainText('No follow-ups match');
  await page.getByLabel('Filter follow-ups').selectOption('closed');
  await selectTask(page, 'case-a');
  await expect(page.locator('#follow-log')).toContainText('Confirm the retained venue observation.');
  const closeReport = JSON.parse(await download(page, 'Download as-of report'));
  expect(closeReport.forecasts[0].reviews[0].snapshot).toEqual(snapshot.snapshot);
  expect(closeReport.followUps.find(t => t.id === 'case-a')).toMatchObject({ state: 'closed', needsReview: false });

  await page.clock.setFixedTime(new Date('2026-08-31T00:00:00Z'));
  await page.getByText('Resolve or withdraw evidence', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Decision', exact: true }).selectOption('withdraw');
  await page.getByLabel('Decision reason').fill('Synthetic source corrected.');
  await page.getByRole('button', { name: 'Record decision' }).click();
  await page.getByLabel('Filter follow-ups').selectOption('needsReview');
  await expect(queue).toContainText('Closure evidence withdrawn');
  await selectTask(page, 'case-a');
  await expect(page.getByLabel('Follow-up action')).toHaveValue('reopen');
  await page.getByLabel('Operator alias').fill('Reader');
  await page.getByLabel('Action note').fill('Recheck after withdrawal.');
  await save(page);
  await page.getByLabel('Filter follow-ups').selectOption('assigned');
  await expect(queue).toContainText('Researcher');
  await selectTask(page, 'case-a');
  await expect(page.locator('#follow-log')).toContainText('Recheck after withdrawal.');

  await page.getByLabel(/View as of/).fill('2026-08-30T00:00:00Z');
  await page.getByRole('button', { name: 'Apply cutoff' }).click();
  await page.getByLabel('Filter follow-ups').selectOption('closed');
  await expect(queue).toContainText('case-a');
  await selectTask(page, 'case-a');
  await expect(page.locator('#follow-form')).toBeHidden();
  await expect(page.locator('#follow-log')).not.toContainText('Recheck after withdrawal.');
  expect(JSON.parse(await download(page, 'Download filed score snapshot'))).toEqual(snapshot);
  await page.getByRole('button', { name: 'Show latest' }).click();
  await expect(page.getByRole('status')).toHaveText('Viewing the latest local records.');
  await page.getByLabel('Filter follow-ups').selectOption('open');
  await selectTask(page, 'case-b');
  await page.getByLabel('Follow-up action').selectOption('close');
  await expect(page.getByLabel('Closure evidence').locator('option')).toHaveCount(1);
  await page.getByLabel('Operator alias').fill('Reader');
  await page.getByLabel('Action note').fill('Updated the review checklist.');
  await save(page);
  await expect(queue).toContainText('No follow-ups match');
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Local register ready.');
  const recovered = JSON.parse(await download(page, 'Download as-of report'));
  expect(recovered.followUps.find(t => t.id === 'case-b')).toMatchObject({ state: 'closed', owner: null, needsReview: false });
  expect(recovered.followUps.find(t => t.id === 'case-a')).toMatchObject({ state: 'assigned', overdue: true });
  await page.getByLabel('Filter follow-ups').selectOption('all');
  await selectTask(page, 'case-a');
  await checkAccessibility(page);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('register a successor, compare absolute horizon ends, preserve a stale revision draft and replay the chain', async ({ page, context, browser }) => {
  test.setTimeout(120000);
  const revisionTime = '2026-08-20T22:30:00Z';
  const scoreTime = '2026-08-21T09:30:00Z';
  const original = examplePacket();
  const receipt = await validationReceipt(original, Date.parse(freeze));
  let ledger = await appendEvent(emptyLedger(), { type: 'register', id: 'original', packet: original, receipt }, Date.parse(freeze));
  function capture(horizon, at) {
    return JSON.stringify({ symbol: original.asset.symbol, quoteCurrency: original.asset.quoteCurrency, venue: original.asset.venue,
      observedAt: original.horizons[horizon].endAt, capturedAt: at, price: 101, sourceUrl: 'https://example.org/retained-fixture' });
  }
  ledger = await appendEvent(ledger, { type: 'observe', id: 'original', horizon: '12h', capture: capture(0, observed) }, Date.parse(observed));
  ledger = await appendEvent(ledger, { type: 'review', id: 'original', reviewer: 'Reader', lesson: 'Inputs need review.',
    followUp: 'Check the next 24-hour boundary.' }, Date.parse(observed));
  const successor = examplePacket();
  successor.reference.capturedAt = '2026-08-20T21:00:00Z';
  successor.riskReview.reviewedAt = '2026-08-20T21:15:00Z';
  for (const horizon of successor.horizons) {
    horizon.endAt = new Date(Date.parse(horizon.endAt) + 12 * 3600000).toISOString();
  }
  successor.horizons[0].scenarios = structuredClone(original.horizons[1].scenarios);
  [20,55,25].forEach((p, i) => { successor.horizons[0].scenarios[i].probability = p; });
  const revisedReceipt = await validationReceipt(successor, Date.parse(revisionTime));
  expect(revisedReceipt.chartEligible).toBe(true);
  const upload = jsonFile('revision.json', JSON.stringify({ format: 'crypto-research-bundle.v1', packet: successor, receipt: revisedReceipt }));
  const prep = async (tab, id) => {
    await tab.getByLabel('Registration type and predecessor').selectOption('original');
    await tab.getByLabel('Revision reason').fill('Updated judgment after the fictional observation.');
    await tab.getByLabel('Forecast ID').fill(id);
    await tab.getByLabel('Packet or bundle JSON').setInputFiles(upload);
  };
  await openRegister(page, revisionTime);
  await page.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('initial.json', JSON.stringify(ledger)));
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await expect(page.locator('#follow-queue')).toContainText('Check the next 24-hour boundary.');
  const stale = await context.newPage();
  try {
    await openRegister(stale, revisionTime);
    await prep(stale, 'alternate');
    await prep(page, 'revised');
    await page.getByRole('button', { name: 'Register revision', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Revision registered in local storage.');
    await expect(page.getByLabel('Selected forecast')).toHaveValue('revised');
    await expect(page.locator('#reviews')).toContainText('No retrospective filed.');
    await expect(page.locator('#captures')).toContainText('No observations retained.');
    const horizons = page.locator('#revision-horizons');
    const matched = horizons.getByRole('row').nth(1);
    await expect(matched).toContainText('24h');
    await expect(matched).toContainText('12h');
    await expect(matched).toContainText('awaiting scores');
    await expect(horizons).toContainText('target mismatch');
    await expect(page.locator('#revision-chain')).toContainText('Updated judgment after the fictional observation.');
    await expect(page.getByLabel('Registration type and predecessor').locator('option:enabled')).toHaveText(['Independent forecast', 'Revise revised · DEMO']);
    await stale.getByRole('button', { name: 'Register revision' }).click();
    await expect(stale.getByRole('alert')).toContainText('Another tab saved changes');
    await stale.getByRole('button', { name: 'Show latest' }).click();
    await expect(stale.getByRole('status')).toHaveText('Viewing the latest local records.');
    await expect(stale.getByRole('button', { name: 'Register revision' })).toBeDisabled();
    await expect(stale.getByLabel('Forecast ID')).toHaveValue('alternate');
  } finally { await stale.close(); }

  await page.getByRole('button', { name: 'Open original', exact: true }).click();
  await expect(page.locator('#reviews')).toContainText('Check the next 24-hour boundary.');
  await page.clock.setFixedTime(new Date(scoreTime));
  await page.getByText('Retain an observation', { exact: true }).click();
  async function retain(horizon, id) {
    await page.getByLabel('Observation horizon').selectOption(horizon);
    await page.getByLabel(/Completed capture JSON/).setInputFiles(jsonFile('close.json', capture(1, scoreTime)));
    await page.getByRole('button', { name: 'Retain capture' }).click();
    await expect(page.locator('#captures time[datetime^="' + original.horizons[1].endAt.slice(0,10) + '"]')).toHaveCount(1);
    await expect(page.locator('#horizons tbody tr').filter({ hasText: horizon }).first()).toContainText('scored');
    await expect(page.getByLabel('Selected forecast')).toHaveValue(id);
  }
  await retain('24h', 'original');
  await page.getByRole('button', { name: 'Open revised', exact: true }).click();
  await retain('12h', 'revised');
  const compare = page.locator('#revision-horizons tbody tr').first();
  await expect(compare).toContainText('comparable');
  await expect(compare).toContainText('-10 / 10 / 0');
  await expect(compare).toContainText('-0.150000');
  const latest = JSON.parse(await download(page, 'Download as-of report'));
  expect(latest.revisions[0].horizons[0]).toMatchObject({ successorHorizon:'12h', predecessorHorizon:'24h', state:'comparable' });
  expect(latest.cohorts.every(c => c.total === 1)).toBe(true);
  await page.getByLabel(/View as of/).fill(observed);
  await page.getByRole('button', { name: 'Apply cutoff' }).click();
  await expect(page.getByRole('status')).toContainText('Viewing historical records');
  await expect(page.locator('#revision-view')).toBeHidden();
  await expect(page.locator('#revision-chain')).toHaveText('');
  const past = JSON.parse(await download(page, 'Download as-of report'));
  expect(past.forecasts.map(f => f.id)).toEqual(['original']);
  expect(past.revisions).toEqual([]);
  await page.getByRole('button', { name: 'Show latest' }).click();
  await expect(page.getByRole('status')).toHaveText('Viewing the latest local records.');
  const backup = await download(page, 'Export full backup');
  const recoveredContext = await browser.newContext({ baseURL: page.url() });
  try {
    const restored = await recoveredContext.newPage();
    await openRegister(restored, scoreTime);
    await restored.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('handoff.json', backup));
    await restored.getByRole('button', { name: 'Restore backup' }).click();
    await expect(restored.getByRole('status')).toHaveText('Backup verified and restored.');
    expect(JSON.parse(await download(restored, 'Download as-of report')).revisions).toEqual(latest.revisions);
    await checkAccessibility(restored);
  } finally { await recoveredContext.close(); }
});

test('compute missing-outcome bounds, inspect excluded cases, and verify coverage at its original cutoff', async ({ page, context }) => {
  test.setTimeout(90000);
  await openRegister(page, final);
  await page.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('register.json', JSON.stringify(await followUpFixture())));
  await page.getByRole('button', { name: 'Restore backup' }).click();
  await expect(page.getByRole('status')).toHaveText('Backup verified and restored.');
  const run = () => page.getByRole('button', { name: 'Run coverage audit' }).click();
  const results = page.locator('#coverage-results');
  const cases = page.locator('#coverage-cases');
  const groups = page.locator('#coverage-groups');
  await run();
  await expect(results).toBeVisible();
  await page.getByLabel('Inspect cohort and horizon').selectOption({ label: 'synthetic · 12h' });
  const group = groups.locator('tbody tr').filter({ hasText: '12h' });
  await expect(group.locator('td').nth(2)).toHaveText('2');
  await expect(group.locator('td').nth(3)).toHaveText('2');
  await expect(group.locator('td').nth(4)).toHaveText('1');
  await expect(group.locator('td').nth(5)).toHaveText('1');
  await expect(group).toContainText('Entire range below uniform');
  await expect(cases.locator('tbody tr')).toHaveCount(2);
  await expect(cases.locator('tbody tr').filter({ hasText:'case-b' })).toContainText('observation unavailable');
  await cases.getByRole('link', { name:'case-b' }).click();
  await expect(page.getByLabel('Selected forecast')).toHaveValue('case-b');
  const bytes = await download(page, 'Download coverage audit');
  const audit = JSON.parse(bytes.toString());
  const twelve = audit.groups.find(g => g.horizon === '12h');
  expect(twelve).toMatchObject({ eligible:2, scored:1, missing:1, observedMeanBrier:0.375, lowerMeanBrier:0.375, upperMeanBrier:0.625 });
  expect(audit.eventCount).toBe(5);
  await page.getByText('Verify a coverage audit', { exact:true }).click();
  const verify = async text => {
    await page.getByLabel(/Coverage audit JSON/).setInputFiles(jsonFile('audit.json', text));
    await page.getByRole('button', { name:'Verify audit file' }).click();
  };
  await verify(bytes);
  await expect(page.locator('#coverage-verdict')).toContainText(audit.head);
  const altered = structuredClone(audit);
  altered.groups.find(g => g.horizon === '12h').missing = 0;
  await verify(JSON.stringify(altered));
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('#coverage-verdict')).toBeHidden();
  await page.getByLabel(/View as of/).fill(freeze);
  await page.getByRole('button', { name:'Apply cutoff' }).click();
  await expect(page.getByRole('status')).toContainText('Viewing historical records');
  await expect(results).toBeHidden();
  await run();
  await expect(groups).toContainText('No eligible cases');
  await expect(cases).toContainText('not matured');
  const prior = JSON.parse(await download(page, 'Download coverage audit'));
  expect(prior.eventCount).toBe(2);
  expect(prior.groups.find(g => g.horizon === '12h')).toMatchObject({ eligible:0, scored:0, missing:0,
    lowerMeanBrier:null, upperMeanBrier:null, excluded:{ not_matured:2 } });
  await verify(bytes);
  await expect(page.getByRole('alert')).toContainText('newer than the selected cutoff');

  await page.getByRole('button', { name:'Show latest' }).click();
  await expect(page.getByRole('status')).toContainText('Viewing the latest');
  await expect(results).toBeHidden();
  await run();
  await expect(results).toBeVisible();
  const writer = await context.newPage();
  try {
    await openRegister(writer, '2026-08-28T10:02:00Z');
    await writer.getByText('File a retrospective', { exact:true }).click();
    await writer.getByLabel('Reviewer alias').fill('Second reader');
    await writer.getByLabel('Lesson from this forecast').fill('Confirm outstanding source coverage.');
    await writer.getByLabel('Follow-up for future research').fill('Review the original cohort.');
    await writer.getByRole('button', { name:'File review' }).click();
    await expect(writer.getByRole('status')).toHaveText('Retrospective filed.');
    await expect(results).toBeHidden();
  } finally { await writer.close(); }
  await page.clock.setFixedTime(new Date('2026-08-28T10:03:00Z'));
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Local register ready.');
  const verifier = page.getByText('Verify a coverage audit', { exact:true });
  if (!await page.getByLabel(/Coverage audit JSON/).isVisible()) await verifier.click();
  await verify(bytes);
  await expect(page.locator('#coverage-verdict')).toContainText('Verified against 5 events');
  await expect(page.locator('#coverage-verdict')).toContainText(audit.head);
  await run();
  await expect(page.locator('#coverage-summary')).toContainText('6 recorded events');
  await checkAccessibility(page);
  await page.setViewportSize({ width:320, height:700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('shared-target model moves from free prices to an anchor and conflicting evidence, preserving historical results', async ({ page, browser }) => {
  test.setTimeout(90000);
  await openRegister(page, final);
  await page.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('synthetic.json', JSON.stringify(await syntheticSharedTargetArchive())));
  await page.getByRole('button', { name:'Restore backup' }).click();
  await expect(page.getByRole('status')).toHaveText('Backup verified and restored.');
  const apply = async (tab, time) => {
    await tab.getByLabel(/View as of/).fill('2026-08-20T' + time + ':00Z');
    await tab.getByRole('button', { name:'Apply cutoff' }).click();
    await expect(tab.locator('#coverage-results')).toBeHidden();
    await tab.getByRole('button', { name:'Run coverage audit' }).click();
    await expect(tab.locator('#coverage-results')).toBeVisible();
    await tab.getByLabel('Inspect cohort and horizon').selectOption({ label:'synthetic · 12h' });
  };
  await apply(page, '10:00');
  await expect(page.locator('#shared-summary')).toContainText('No eligible cases');
  await apply(page, '22:00');
  await expect(page.locator('#shared-summary')).toContainText('Independent-case mean Brier is 0 to 2.');
  await expect(page.locator('#shared-summary')).toContainText('Shared-target mean Brier is 1 to 2.');
  const targets = page.locator('#shared-targets');
  await expect(targets).toContainText('demo-bear, demo-bull');
  await expect(targets).toContainText('No accepted price');
  const historical = await download(page, 'Download coverage audit');
  const audit = JSON.parse(historical);
  expect(audit.format).toBe('crypto-research-coverage.v2');
  const group = audit.groups.find(g => g.horizon === '12h');
  expect(group.sharedTargets.targets[0]).toMatchObject({ scored:0, missing:2, status:'free_price' });
  expect(group.sharedTargets.targets[0].lowerWitnessPrice).toEqual(expect.any(Number));
  expect(group.sharedTargets.targets[0].upperWitnessPrice).toEqual(expect.any(Number));
  await apply(page, '23:00');
  await expect(targets).toContainText('Anchored to accepted price');
  await expect(targets).toContainText('90 / 90');
  await expect(page.locator('#shared-summary')).toContainText('Shared-target mean Brier is 1 (fixed)');
  await expect(page.locator('#coverage-cases')).toContainText('observation unavailable');
  await apply(page, '23:30');
  await expect(targets).toContainText('Conflicting accepted prices');
  await expect(targets).toContainText('90, 110');
  await expect(page.locator('#shared-summary')).toContainText('Shared-target mean withheld');
  await expect(page.locator('#shared-summary')).toContainText('Independent-case mean Brier is 0 (fixed)');
  await page.getByRole('button', { name:'Show latest' }).click();
  await expect(page.getByRole('status')).toContainText('Viewing the latest');
  const backup = await download(page, 'Export full backup');
  const recovered = await browser.newContext({ baseURL:page.url() });
  try {
    const restored = await recovered.newPage();
    await openRegister(restored, final);
    await restored.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('backup.json', backup));
    await restored.getByRole('button', { name:'Restore backup' }).click();
    await expect(restored.getByRole('status')).toHaveText('Backup verified and restored.');
    await apply(restored, '22:00');
    expect(await download(restored, 'Download coverage audit')).toEqual(historical);
    await restored.getByText('Verify a coverage audit', { exact:true }).click();
    await restored.getByLabel(/Coverage audit JSON/).setInputFiles(jsonFile('historical.json', historical));
    await restored.getByRole('button', { name:'Verify audit file' }).click();
    await expect(restored.locator('#coverage-verdict')).toContainText(audit.head);
    await restored.getByRole('button', {name:'Run coverage audit'}).click();
    await expect(restored.locator('#coverage-verdict')).toBeHidden();
    const legacy = await readFile(new URL('../fixtures/shared-target-coverage-v1.json', import.meta.url));
    await restored.getByLabel(/Coverage audit JSON/).setInputFiles(jsonFile('coverage-v1.json', legacy));
    await restored.getByRole('button', { name:'Verify audit file' }).click();
    await expect(restored.getByRole('status')).toHaveText('Coverage audit verified.');
    await expect(restored.locator('#coverage-verdict')).toContainText(JSON.parse(legacy).head);
    const forged = structuredClone(audit);
    forged.groups.find(g => g.horizon === '12h').sharedTargets.lowerMeanBrier = 0;
    await restored.getByLabel(/Coverage audit JSON/).setInputFiles(jsonFile('edited.json', JSON.stringify(forged)));
    await restored.getByRole('button', { name:'Verify audit file' }).click();
    await expect(restored.getByRole('alert')).toContainText('differs');
    await expect(restored.locator('#coverage-verdict')).toBeHidden();
    await checkAccessibility(restored);
  } finally { await recovered.close(); }
});

async function restoreRegister(page, ledger) {
  await page.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('backup.json', JSON.stringify(ledger)));
  await page.getByRole('button', { name:'Restore backup' }).click();
  await expect(page.getByRole('status')).toHaveText('Backup verified and restored.');
}

async function previewHandoff(page, incoming, heading) {
  await page.getByLabel(/Incoming handoff JSON/).setInputFiles(jsonFile('incoming.json', JSON.stringify(incoming)));
  await page.getByRole('button', { name:'Preview handoff' }).click();
  await expect(page.locator('#handoff-relation')).toHaveText(heading);
}

test('review the exact handoff, apply a continuation once, retain both sides of a fork and recover', async ({page, browser}) => {
  test.setTimeout(90000);
  const {prefix, continuation, fork} = await syntheticHandoffArchives();
  await openRegister(page, final);
  await restoreRegister(page, prefix);
  await previewHandoff(page, continuation, 'Incoming history extends this register');
  await expect(page.locator('#handoff-positions')).toContainText(prefix.head);
  await expect(page.locator('#handoff-positions')).toContainText(continuation.head);
  await expect(page.locator('#handoff-incoming tbody tr')).toHaveCount(2);
  await expect(page.locator('#handoff-incoming')).toContainText(continuation.events[2].hash);
  await expect(page.locator('#handoff-local')).toContainText('none');
  const invalid = structuredClone(continuation);
  invalid.events.at(-1).command.capture += ' ';
  await page.getByLabel(/Incoming handoff JSON/).setInputFiles(jsonFile('invalid.json', JSON.stringify(invalid)));
  await expect(page.locator('#apply-handoff')).toBeHidden();
  await page.getByRole('button', { name:'Preview handoff' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('#handoff-preview')).toBeHidden();
  await previewHandoff(page, continuation, 'Incoming history extends this register');
  await page.getByLabel(/View as of/).fill(observed);
  await page.getByRole('button', { name:'Apply cutoff' }).click();
  await expect(page.getByRole('status')).toContainText('Viewing historical records');
  await expect(page.locator('#handoff-preview')).toBeHidden();
  await page.getByRole('button', { name:'Show latest' }).click();
  await expect(page.getByRole('status')).toContainText('Viewing the latest');
  await expect(page.locator('#apply-handoff')).toBeHidden();
  await previewHandoff(page, continuation, 'Incoming history extends this register');
  await page.getByRole('button', { name:'Apply reviewed extension' }).click();
  await expect(page.getByRole('status')).toHaveText('Handoff applied. Added 2 events.');
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Local register ready.');
  const backup = await download(page, 'Export full backup');
  expect(JSON.parse(backup)).toEqual(continuation);

  await previewHandoff(page, continuation, 'Identical histories');
  await expect(page.locator('#apply-handoff')).toBeHidden();
  await previewHandoff(page, prefix, 'Incoming history is behind');
  await expect(page.locator('#handoff-local tbody tr')).toHaveCount(2);
  await expect(page.locator('#apply-handoff')).toBeHidden();
  await previewHandoff(page, fork, 'Histories have diverged');
  await expect(page.locator('#handoff-positions')).toContainText(prefix.head);
  await expect(page.locator('#handoff-local')).toContainText(continuation.events[3].hash);
  await expect(page.locator('#handoff-local')).toContainText('110 · USD');
  await expect(page.locator('#handoff-incoming')).toContainText('111 · USD');
  await expect(page.locator('#handoff-incoming')).toContainText(fork.events[3].hash);
  await expect(page.locator('#apply-handoff')).toBeHidden();
  await checkAccessibility(page);
  await page.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('fork.json', JSON.stringify(fork)));
  await page.getByRole('button', { name:'Restore backup' }).click();
  await expect(page.getByRole('alert')).toContainText('empty register');
  expect(await download(page, 'Export full backup')).toEqual(backup);
  const clean = await browser.newContext({baseURL:page.url()});
  try {
    const recovered = await clean.newPage();
    await openRegister(recovered, final);
    await restoreRegister(recovered, JSON.parse(backup));
    await recovered.getByLabel(/View as of/).fill(observed);
    await recovered.getByRole('button', { name:'Apply cutoff' }).click();
    await expect(recovered.getByRole('status')).toContainText('Viewing historical records');
    await recovered.getByRole('button', { name:'Run coverage audit' }).click();
    await expect(recovered.locator('#coverage-results')).toBeVisible();
    const snapshot = JSON.parse(await download(recovered, 'Download coverage audit'));
    expect(snapshot.head).toBe(prefix.head);
    expect(snapshot.eventCount).toBe(2);
    expect(snapshot.groups.find(g => g.horizon === '12h')).toMatchObject({eligible:2,scored:0,missing:2});
  } finally { await clean.close(); }
});

test('a competing tab invalidates the reviewed handoff and its own continuation wins intact', async ({page,context}) => {
  const {prefix, continuation, fork} = await syntheticHandoffArchives();
  await openRegister(page, final);
  await restoreRegister(page, prefix);
  await previewHandoff(page, continuation, 'Incoming history extends this register');
  const sibling = await context.newPage();
  try {
    await openRegister(sibling, final);
    await previewHandoff(sibling, fork, 'Incoming history extends this register');
    await sibling.getByRole('button', { name:'Apply reviewed extension' }).click();
    await expect(sibling.getByRole('status')).toHaveText('Handoff applied. Added 2 events.');
    await expect(page.locator('#handoff-preview')).toBeHidden();
    await expect(page.getByRole('status')).toContainText('Another tab changed the register');
    await page.getByRole('button', { name:'Preview handoff' }).click();
    await expect(page.getByRole('alert')).toContainText('changed in another tab');
    await page.getByRole('button', { name:'Show latest' }).click();
    await expect(page.getByRole('status')).toContainText('Viewing the latest');
    await previewHandoff(page, continuation, 'Histories have diverged');
    await expect(page.locator('#apply-handoff')).toBeHidden();
    expect(JSON.parse(await download(page, 'Export full backup'))).toEqual(fork);
  } finally { await sibling.close(); }
});

test('concurrent handoff applies from the same reviewed head commit exactly one tail without tab notifications', async ({page,context}) => {
  test.setTimeout(60000);
  await context.addInitScript(() => { Object.defineProperty(window, 'BroadcastChannel', { value:undefined }); });
  const {prefix, continuation, fork} = await syntheticHandoffArchives();
  await openRegister(page, final);
  await restoreRegister(page, prefix);
  const other = await context.newPage();
  try {
    await openRegister(other, final);
    await Promise.all([previewHandoff(page, continuation, 'Incoming history extends this register'),
      previewHandoff(other, fork, 'Incoming history extends this register')]);
    const tabs = [page, other];
    await Promise.all(tabs.map(tab => tab.getByRole('button', { name:'Apply reviewed extension' }).click()));
    await expect.poll(async () => {
      const verdicts = await Promise.all(tabs.map(async tab => {
        if (await tab.getByRole('alert').isVisible()) return 'stale';
        return (await tab.getByRole('status').textContent()) === 'Handoff applied. Added 2 events.' ? 'applied' : 'pending';
      }));
      return verdicts.sort();
    }).toEqual(['applied','stale']);
    const winner = (await page.getByRole('alert').isVisible()) ? fork : continuation;
    await page.reload();
    await expect(page.getByRole('status')).toHaveText('Local register ready.');
    expect(JSON.parse(await download(page, 'Export full backup'))).toEqual(winner);
  } finally { await other.close(); }
});

test('read back a scored worksheet, correct it from retained bytes, and replay the source audit', async ({page,context,browser}) => {
  test.setTimeout(90000);
  const archive = await syntheticSourceArchive();
  const [registration, incorrect, withdrawal, correction] = archive.events;
  const prefix = {...archive, head:incorrect.hash, events:[registration,incorrect]};
  const tape = Buffer.from(incorrect.command.artifact, 'base64');
  const run = async tab => {
    await tab.getByRole('button', {name:'Run source audit'}).click();
    await expect(tab.locator('#source-results')).toBeVisible();
  };
  const asOf = async (tab, date) => {
    await tab.getByLabel(/View as of/).fill(date);
    await tab.getByRole('button', {name:'Apply cutoff'}).click();
    await expect(tab.getByRole('status')).toContainText('Viewing historical records');
    await expect(tab.locator('#source-results')).toBeHidden();
    await run(tab);
  };
  await openRegister(page, final);
  await restoreRegister(page, prefix);
  await asOf(page, observed);
  await expect(page.locator('#source-summary')).toContainText('Scored sources needing review 1');
  const reviewOnly = page.getByLabel('Show only scored sources needing review');
  await reviewOnly.check();
  const mismatch = page.locator('#source-rows tbody tr').filter({hasText:'Score needs review'});
  await expect(mismatch).toContainText('Worksheet and tape disagree');
  await expect(mismatch.getByRole('cell', {name:'90', exact:true})).toBeVisible();
  await expect(mismatch).toContainText('Row 2 · 110');
  await expect(mismatch).toContainText('Row 3 · 110');
  const earlyBytes = await download(page, 'Download source audit');
  const early = JSON.parse(earlyBytes);
  expect(early).toMatchObject({head:prefix.head,eventCount:2,rows:[{scoredSource:true,status:'mismatch',withdrawn:false}]});
  await mismatch.getByText('Source identity').click();
  await expect(mismatch).toContainText(early.rows[0].sourceArtifactSha256);
  await mismatch.getByRole('button', {name:'demo-bear · 12h'}).click();
  await expect(page.getByRole('button', {name:'Download ' + early.rows[0].observationId.slice(0,12),exact:true})).toBeFocused();
  expect(await download(page, 'Download source ('+tape.length+' bytes)')).toEqual(tape);

  const writer = await context.newPage();
  try {
    await openRegister(writer, withdrawal.at);
    await run(writer);
    await writer.locator('#source-rows button').click();
    await writer.getByText('Resolve or withdraw evidence', {exact:true}).click();
    await expect(writer.getByRole('combobox', {name:'Retained observation', exact:true})).toHaveValue('12h:'+early.rows[0].observationId);
    await writer.getByRole('combobox', {name:'Decision', exact:true}).selectOption('withdraw');
    await writer.getByLabel('Decision reason').fill(withdrawal.command.reason);
    await writer.getByRole('button', {name:'Record decision'}).click();
    await expect(writer.getByRole('status')).toHaveText('Evidence decision recorded.');
    await expect(writer.locator('#source-results')).toBeHidden();
    await expect(page.locator('#source-results')).toBeHidden();
    await run(writer);
    await expect(writer.locator('#source-summary')).toContainText('Scored sources 0');
    await expect(writer.locator('#source-rows')).toContainText('Withdrawn');
    await writer.clock.setFixedTime(new Date(correction.at));
    await writer.getByText('Retain an observation', {exact:true}).click();
    await writer.getByRole('combobox', {name:'Observation horizon',exact:true}).selectOption(correction.command.horizon);
    await writer.getByLabel(/Completed capture JSON/).setInputFiles(jsonFile('correction.json', correction.command.capture));
    await writer.getByLabel(/Source artifact/).setInputFiles({name:'demo-tape.json',mimeType:'application/json',buffer:tape});
    await writer.getByRole('button', {name:'Retain capture'}).click();
    await expect(writer.getByRole('status')).toHaveText('Observation retained.');
  } finally { await writer.close(); }
  await page.clock.setFixedTime(new Date(final));
  await page.getByRole('button', {name:'Show latest'}).click();
  const saved = await download(page, 'Export full backup');
  expect(JSON.parse(saved)).toEqual(archive);
  await asOf(page, '2026-08-20T23:00:00Z');
  await expect(page.locator('#source-summary')).toContainText('Matched scored sources 1 · Scored sources needing review 0');
  await expect(page.locator('#source-rows')).toContainText('No scored sources need review');
  const completeExport = JSON.parse(await download(page, 'Download source audit'));
  expect(completeExport.rows).toHaveLength(2);
  await reviewOnly.uncheck();
  await expect(page.locator('#source-rows tbody tr')).toHaveCount(2);
  await expect(page.locator('#source-rows tbody tr').filter({hasText:'Withdrawn'})).toContainText('Worksheet and tape disagree');
  await expect(page.locator('#source-rows tbody tr').filter({hasText:'used for scoring'})).toContainText('Prices match');
  const after = JSON.parse(await download(page, 'Download source audit'));
  expect(after).toMatchObject({head:archive.head,eventCount:4,rows:[{status:'mismatch',withdrawn:true,scoredSource:false},
    {status:'matched',withdrawn:false,scoredSource:true,worksheetPrice:110}]});
  await checkAccessibility(page);
  await page.setViewportSize({width:320,height:700});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', {name:'Show latest'}).click();
  expect(await download(page, 'Export full backup')).toEqual(saved);
  const recovery = await browser.newContext({baseURL:page.url()});
  try {
    const restored = await recovery.newPage();
    await openRegister(restored, final);
    await restoreRegister(restored, JSON.parse(saved));
    await asOf(restored, observed);
    expect(await download(restored, 'Download source audit')).toEqual(earlyBytes);
  } finally { await recovery.close(); }
});

test('seal a prospective roster, inspect its complete score, then replay it after a withdrawal', async ({page,context,browser}) => {
  test.setTimeout(90000);
  const archive = await syntheticStudyArchive();
  const {id,question,members} = syntheticStudyPlan;
  const at = hhmm => '2026-08-20T'+hhmm+':00Z';
  const prefix = n => ({...archive,head:archive.events[n-1].hash,events:archive.events.slice(0,n)});
  const card = page.locator('#study-results');
  const inspect = async tab => {
    await tab.getByRole('button', {name:'Inspect study scorecard'}).click();
    await expect(tab.locator('#study-results')).toBeVisible();
  };
  const cutoff = async (tab,date) => {
    await tab.getByLabel(/View as of/).fill(date);
    await tab.getByRole('button', {name:'Apply cutoff'}).click();
    await expect(tab.getByRole('status')).toContainText('Viewing historical records');
    await expect(tab.locator('#study-results')).toBeHidden();
  };
  await openRegister(page, at('10:00'));
  await restoreRegister(page, prefix(2));
  await page.getByText('Set up a study', {exact:true}).click();
  await page.getByLabel('Study ID', {exact:true}).fill(id);
  await page.getByLabel('Study question').fill(question);
  const seal = page.getByRole('button', {name:'Seal study',exact:true});
  await seal.click();
  await expect(page.getByRole('alert')).toContainText('distinct original case IDs');
  expect(JSON.parse(await download(page, 'Export full backup'))).toEqual(prefix(2));
  for (const member of members) await page.getByRole('checkbox', {name:new RegExp('^'+member+' ·')}).check();
  await seal.click();
  await expect(page.getByRole('status')).toContainText('Study sealed.');
  expect(JSON.parse(await download(page,'Export full backup'))).toEqual(prefix(3));
  await inspect(page);
  await expect(page.locator('#study-question')).toHaveText(question);
  await expect(page.locator('#study-progress')).toContainText('Scored 0 of 2 · Pending 2');
  const writer = await context.newPage();
  let complete;
  try {
    await openRegister(writer, final);
    await previewHandoff(writer,prefix(7),'Incoming history extends this register');
    await writer.getByRole('button',{name:'Apply reviewed extension'}).click();
    await expect(writer.getByRole('status')).toContainText('Handoff applied.');
    await expect(card).toBeHidden();
    await page.getByRole('button',{name:'Inspect study scorecard'}).click();
    await expect(page.getByRole('alert')).toContainText('changed in another tab');
    await page.getByRole('button',{name:'Show latest'}).click();
    await expect(page.getByRole('status')).toContainText('Viewing the latest');
    await cutoff(page, at('09:59'));
    await expect(page.getByText('No studies were sealed by this cutoff.')).toBeVisible();
    await expect(page.getByRole('button',{name:'Inspect study scorecard'})).toBeHidden();
    await expect(page.getByText('Set up a study',{exact:true})).toBeHidden();
    await cutoff(page, at('21:15'));
    await inspect(page);
    await expect(page.locator('#study-progress')).toContainText('Scored 1 of 2 · Pending 0 · Unresolved 1');
    await expect(page.locator('#study-scores')).toContainText('awaits every member');
    await expect(page.locator('#study-calibration-status')).toContainText('Observed rates are withheld');
    await expect(page.locator('#study-calibration')).not.toContainText('25%');
    await cutoff(page, at('22:00'));
    await inspect(page);
    await expect(page.locator('#study-progress')).toContainText('Complete · Scored 2 of 2');
    await expect(page.locator('#study-scores')).toContainText('Mean Brier 1 · Uniform reference');
    await expect(page.locator('#study-scores')).toContainText('Above uniform');
    await expect(page.locator('#study-rows tbody tr')).toHaveCount(2);
    const bins=page.locator('#study-calibration tbody tr');
    await expect(bins.nth(0).locator('td')).toHaveText(['0%','4','1','25%']);
    await expect(bins.nth(1).locator('td')).toHaveText(['100%','2','1','50%']);
    await expect(page.locator('#study-rows')).not.toContainText('outside');
    await page.locator('#study-rows').getByRole('link',{name:'study-bull'}).click();
    await expect(page.locator('#forecast')).toHaveValue('study-bull');
    complete = await download(page,'Download study scorecard');
    expect(JSON.parse(complete)).toMatchObject({eventCount:7,head:prefix(7).head,
      study:{id,sealHash:prefix(3).head,members},summary:{expected:2,scored:2,meanBrier:1}});
    await checkAccessibility(page);
    await page.setViewportSize({width:320,height:700});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await writer.clock.setFixedTime(new Date(at('23:00')));
    const withdrawal = archive.events[7].command;
    await writer.locator('#forecast').selectOption(withdrawal.id);
    await writer.getByText('Resolve or withdraw evidence',{exact:true}).click();
    await writer.getByRole('combobox',{name:'Retained observation',exact:true}).selectOption(withdrawal.horizon+':'+withdrawal.observationId);
    await writer.getByRole('combobox',{name:'Decision',exact:true}).selectOption('withdraw');
    await writer.getByLabel('Decision reason').fill(withdrawal.reason);
    await writer.getByRole('button',{name:'Record decision'}).click();
    await expect(writer.getByRole('status')).toHaveText('Evidence decision recorded.');
    await expect(card).toBeHidden();
    await expect(page.getByRole('button',{name:'Download study scorecard'})).toBeHidden();
  } finally { await writer.close(); }
  await page.clock.setFixedTime(new Date(final));
  await page.getByRole('button',{name:'Show latest'}).click();
  await inspect(page);
  const current = JSON.parse(await download(page,'Download study scorecard'));
  expect(current.calibration.status).toBe('awaiting_outcomes');
  expect(current.calibration.groups.map(group=>group.observedPercent)).toEqual([null,null]);
  expect(current).toMatchObject({head:archive.head,study:{members},summary:{status:'incomplete',expected:2,scored:1,
    pending:0,unresolved:1,meanBrier:null,comparison:'awaiting_outcomes'}});
  if (!await seal.isVisible()) await page.getByText('Set up a study',{exact:true}).click();
  await page.getByLabel('Study ID',{exact:true}).fill('late-cohort');
  await page.getByLabel('Study question').fill('Can this roster still be sealed?');
  await page.getByRole('checkbox',{name:/^study-bear ·/}).check();
  await seal.click();
  await expect(page.getByRole('alert')).toContainText('strictly before');
  const saved = await download(page,'Export full backup');
  expect(JSON.parse(saved)).toEqual(archive);
  const clean = await browser.newContext({baseURL:page.url()});
  try {
    const restored = await clean.newPage();
    await openRegister(restored,final);
    await restoreRegister(restored,JSON.parse(saved));
    await cutoff(restored,at('22:00'));
    await inspect(restored);
    expect(await download(restored,'Download study scorecard')).toEqual(complete);
  } finally { await clean.close(); }
});

test('seal a resolution rule, retain both tiers through the exclusive cutoff, withdraw and recover', async ({page,context,browser}) => {
  test.setTimeout(90000);
  const archive = await syntheticResolutionArchive();
  const planEvent = archive.events.find(e => e.command.type === 'plan-resolution');
  const plan = planEvent.command;
  const prefix = n => ({...archive, head:archive.events[n-1].hash, events:archive.events.slice(0,n)});
  const cutoff = async (tab,time) => {
    await tab.getByLabel(/View as of/).fill('2026-08-20T'+time+':00Z');
    await tab.getByRole('button',{name:'Apply cutoff'}).click();
    await expect(tab.getByRole('status')).toContainText('Viewing historical records');
  };
  const result = page.locator('#resolution-result');
  await openRegister(page,planEvent.at);
  await restoreRegister(page,prefix(planEvent.seq-1));
  await expect(page.locator('#resolution-panel')).toBeHidden();
  await page.getByText('Set an outcome resolution plan',{exact:true}).click();
  await page.getByRole('combobox',{name:'Plan horizon',exact:true}).selectOption(plan.horizon);
  await page.getByLabel('Terminal price definition').fill(plan.definition);
  await page.getByLabel('Primary source URL').fill(plan.primaryUrl);
  await page.getByLabel(/Reserve source URL/).fill(plan.reserveUrl);
  const deadline = page.getByLabel(/Exclusive receipt deadline/);
  await deadline.fill('2026-08-20T20:59:00Z');
  const seal = page.getByRole('button',{name:'Seal resolution plan'});
  await seal.click();
  await expect(page.getByRole('alert')).toContainText(/deadline/i);
  expect(JSON.parse(await download(page,'Export full backup'))).toEqual(prefix(planEvent.seq-1));
  await deadline.fill(plan.deadline);
  await seal.click();
  await expect(page.getByRole('status')).toHaveText('Resolution plan sealed.');
  await expect(result).toContainText('Before target close');
  await expect(page.locator('#resolution-definition')).toContainText(plan.definition);
  await expect(page.locator('#resolution-timing')).toContainText('Exclusive receipt deadline');
  await expect(page.getByRole('combobox',{name:'Plan horizon',exact:true}).locator('option[value="12h"]')).toHaveCount(0);
  const receipt = JSON.parse(await download(page,'Download resolution record'));
  expect(receipt).toMatchObject({id:plan.id,horizon:plan.horizon,planHash:planEvent.hash,resolution:{planSeq:planEvent.seq}});
  expect(JSON.parse(await download(page,'Export full backup'))).toEqual(prefix(planEvent.seq));

  await page.getByText('Retain an observation',{exact:true}).click();
  const observations = archive.events.filter(e => e.command.type === 'observe');
  for (const e of observations) {
    await page.clock.setFixedTime(new Date(e.at));
    await page.getByRole('combobox',{name:'Observation horizon',exact:true}).selectOption(plan.horizon);
    await page.getByLabel(/Completed capture JSON/).setInputFiles(jsonFile('capture.json',e.command.capture));
    if (e.command.artifact) await page.getByLabel(/Source artifact/).setInputFiles({
      name:'retained.bin',mimeType:'application/octet-stream',buffer:Buffer.from(e.command.artifact,'base64')});
    await page.getByRole('button',{name:'Retain capture'}).click();
    await expect(page.getByRole('status')).toHaveText('Observation retained.');
    if (Date.parse(e.at) < Date.parse(plan.deadline)) {
      await expect(result).toContainText('Collecting observations');
      await expect(result).toContainText('No final price');
    }
  }
  await expect(result).toContainText('Selected primary source '+plan.primaryUrl+' · Final price 94');
  await expect(page.locator('#resolution-price-note')).toContainText('retained source file may show a different price');
  const rows = page.locator('#resolution-candidates tbody tr');
  await expect(rows.filter({hasText:'late'}).getByRole('cell',{name:'110',exact:true})).toBeVisible();
  await expect(rows.filter({hasText:'eligible · selected'}).getByRole('cell',{name:'94',exact:true})).toBeVisible();
  await page.getByText('Plan receipt',{exact:true}).click();
  await expect(page.locator('#resolution-receipt')).toContainText(planEvent.hash);
  await page.getByRole('button',{name:'Check selected source file'}).click();
  await expect(page.locator('#resolution-readback')).toContainText('Worksheet and tape disagree · Score source needs review · Tape row 1 price 95');
  const before = await download(page,'Download resolution record');
  expect(JSON.parse(before)).toMatchObject({state:'scored',observedPrice:94,resolution:{status:'resolved',tier:'primary'},selectedSourceReadback:{status:'mismatch',needsReview:true}});
  await checkAccessibility(page);
  await page.setViewportSize({width:320,height:700});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  const writer = await context.newPage();
  try {
    const e = archive.events.find(event => event.command.type === 'withdraw');
    await openRegister(writer,e.at);
    await writer.getByText('Resolve or withdraw evidence',{exact:true}).click();
    await writer.getByRole('combobox',{name:'Retained observation',exact:true}).selectOption(plan.horizon+':'+e.command.observationId);
    const decision = writer.getByRole('combobox',{name:'Decision',exact:true});
    await expect(decision.locator('option[value=adjudicate]')).toHaveCount(0);
    await decision.selectOption('withdraw');
    await writer.getByLabel('Decision reason').fill(e.command.reason);
    await writer.getByRole('button',{name:'Record decision'}).click();
    await expect(writer.getByRole('status')).toHaveText('Evidence decision recorded.');
    await expect(page.locator('#resolution-stale')).toBeVisible();
    await expect(page.getByRole('button',{name:'Download resolution record'})).toBeHidden();
    await page.getByRole('button',{name:'Download as-of report'}).click();
    await expect(page.getByRole('alert')).toContainText('changed in another tab');
  } finally { await writer.close(); }
  await page.clock.setFixedTime(new Date(final));
  await page.getByRole('button',{name:'Show latest'}).click();
  await expect(result).toContainText('Selected reserve source '+plan.reserveUrl+' · Final price 106');
  await expect(page.locator('#resolution-setup')).toBeHidden();
  await page.getByRole('button',{name:'Check selected source file'}).click();
  await expect(page.locator('#resolution-readback')).toContainText('Unsupported source format · Score source needs review');
  await expect(rows.filter({hasText:'withdrawn'}).getByRole('cell',{name:'94',exact:true})).toBeVisible();
  const saved = await download(page,'Export full backup');
  expect(JSON.parse(saved)).toEqual(archive);
  const clean = await browser.newContext({baseURL:page.url()});
  try {
    const restored = await clean.newPage();
    await openRegister(restored,final);
    await restoreRegister(restored,JSON.parse(saved));
    await cutoff(restored,'09:59');
    await expect(restored.locator('#resolution-panel')).toBeHidden();
    await expect(restored.getByText('Set an outcome resolution plan',{exact:true})).toBeHidden();
    await cutoff(restored,'21:10');
    expect(await download(restored,'Download resolution record')).toEqual(before);
    await restored.clock.setFixedTime(new Date('2026-08-21T08:59:00Z'));
    await restored.getByRole('button',{name:'Show latest'}).click();
    await restored.getByText('Set an outcome resolution plan',{exact:true}).click();
    const target = restored.getByRole('combobox',{name:'Plan horizon',exact:true});
    await target.selectOption('24h');
    await restored.getByLabel('Terminal price definition').fill(plan.definition);
    await restored.getByLabel('Primary source URL').fill(plan.primaryUrl);
    await restored.getByLabel(/Exclusive receipt deadline/).fill('2026-08-21T09:10:00Z');
    await restored.clock.setFixedTime(new Date('2026-08-21T09:00:00Z'));
    await restored.getByRole('button',{name:'Seal resolution plan'}).click();
    await expect(restored.getByRole('alert')).toContainText('selected horizon has closed');
    await expect(target.locator('option[value="24h"]')).toHaveCount(0);
    await expect(target).toHaveValue('');
    expect(await download(restored,'Export full backup')).toEqual(saved);
  } finally { await clean.close(); }
});

test('seal fixed paired roles, withhold unequal prices and reproduce the corrected signed difference', async ({page,context,browser}) => {
  test.setTimeout(120000);
  const archive = await syntheticTrialArchive();
  const plan = syntheticTrialPlan;
  const prefix = n => ({...archive,head:archive.events[n-1].hash,events:archive.events.slice(0,n)});
  const inspect = async tab => {
    await tab.getByRole('button',{name:'Inspect trial scorecard'}).click();
    await expect(tab.locator('#trial-results')).toBeVisible();
  };
  const cutoff = async (tab,time) => {
    await tab.getByLabel(/View as of/).fill('2026-08-20T'+time+':00Z');
    await tab.getByRole('button',{name:'Apply cutoff'}).click();
    await expect(tab.getByRole('status')).toContainText('Viewing historical records');
    await expect(tab.locator('#trial-results')).toBeHidden();
  };
  await openRegister(page,archive.events[2].at);
  await restoreRegister(page,prefix(2));
  await page.getByText('Set up a paired trial',{exact:true}).click();
  const importFile = page.getByLabel(/Trial plan JSON/);
  await importFile.setInputFiles(jsonFile('broken.json','{"id":"first","id":"second"}'));
  await page.getByRole('button',{name:'Load trial plan'}).click();
  await expect(page.getByRole('alert')).toContainText(/duplicate/i);
  await importFile.setInputFiles(jsonFile('plan.json',JSON.stringify(plan)));
  await page.getByRole('button',{name:'Load trial plan'}).click();
  await expect(page.getByRole('status')).toContainText('Review the roles before sealing');
  await expect(page.getByLabel('Trial question')).toHaveValue(plan.question);
  await page.getByRole('button',{name:'Add pair'}).click();
  const extra = page.getByRole('group',{name:'Pair 2'});
  await expect(extra).toBeVisible();
  await extra.getByRole('button',{name:'Remove pair'}).click();
  const challenger = page.getByRole('combobox',{name:'Challenger forecast',exact:true});
  const reference = page.getByRole('combobox',{name:'Reference forecast',exact:true});
  await expect(reference).toHaveValue('demo-bear');
  await expect(challenger).toHaveValue('demo-bull');
  await challenger.selectOption('demo-bear');
  await page.getByRole('button',{name:'Seal paired trial'}).click();
  await expect(page.getByRole('alert')).toContainText('only one trial role');
  expect(JSON.parse(await download(page,'Export full backup'))).toEqual(prefix(2));
  await challenger.selectOption('demo-bull');
  await page.getByRole('button',{name:'Seal paired trial'}).click();
  await expect(page.getByRole('status')).toHaveText('Paired trial sealed.');
  expect(JSON.parse(await download(page,'Export full backup'))).toEqual(prefix(3));
  await inspect(page);
  await expect(page.locator('#trial-rows')).toContainText('Awaiting both scores');
  await expect(page.locator('#trial-progress')).toContainText('Comparable pairs 0 of 1');
  const writer = await context.newPage();
  let complete;
  try {
    await openRegister(writer,final);
    await previewHandoff(writer,prefix(7),'Incoming history extends this register');
    await writer.getByRole('button',{name:'Apply reviewed extension'}).click();
    await expect(writer.getByRole('status')).toContainText('Handoff applied.');
    await expect(page.locator('#trial-results')).toBeHidden();
    await page.getByRole('button',{name:'Inspect trial scorecard'}).click();
    await expect(page.getByRole('alert')).toContainText('changed in another tab');
    await page.getByRole('button',{name:'Show latest'}).click();
    await expect(page.getByRole('status')).toHaveText('Viewing the latest local records.');
    await cutoff(page,'09:59');
    await expect(page.getByText('No paired trials were sealed by this cutoff.')).toBeVisible();
    await expect(page.getByRole('button',{name:'Inspect trial scorecard'})).toBeHidden();
    await expect(page.getByText('Set up a paired trial',{exact:true})).toBeHidden();
    await cutoff(page,'21:15');
    await inspect(page);
    await expect(page.locator('#trial-rows')).toContainText('Observed prices differ');
    await expect(page.locator('#trial-rows')).toContainText('Price 90 · Brier 0');
    await expect(page.locator('#trial-rows')).toContainText('Price 110 · Brier 0');
    expect(JSON.parse(await download(page,'Download trial scorecard'))).toMatchObject({
      summary:{expected:1,comparable:0,meanDeltaBrier:null},rows:[{status:'price_mismatch',deltaBrier:null}]});
    await cutoff(page,'22:00');
    await inspect(page);
    await expect(page.locator('#trial-comparison')).toContainText('Mean Brier difference +2 (challenger minus reference) · Reference has lower mean loss');
    await page.locator('#trial-rows').getByRole('link',{name:'demo-bull'}).click();
    await expect(page.locator('#forecast')).toHaveValue('demo-bull');
    complete = await download(page,'Download trial scorecard');
    const card = JSON.parse(complete);
    expect(card).toMatchObject({eventCount:7,head:prefix(7).head,trial:{pairs:plan.pairs,sealHash:prefix(3).head},
      summary:{comparable:1,meanDeltaBrier:2,comparison:'reference_lower'},rows:[{reference:{observedBrier:0},challenger:{observedBrier:2}}]});
    const role = page.locator('#trial-rows td').filter({has:page.getByRole('link',{name:'demo-bull'})});
    await expect(role).toContainText('Outcome Bear');
    await role.getByText('Evidence identifiers').click();
    await expect(role).toContainText(card.rows[0].challenger.observationId);
    await checkAccessibility(page);
    await page.setViewportSize({width:320,height:700});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const last = archive.events.at(-1);
    await writer.clock.setFixedTime(new Date(last.at));
    await writer.locator('#forecast').selectOption(last.command.id);
    await writer.getByText('Resolve or withdraw evidence',{exact:true}).click();
    await writer.getByRole('combobox',{name:'Retained observation',exact:true}).selectOption(last.command.horizon+':'+last.command.observationId);
    await writer.getByRole('combobox',{name:'Decision',exact:true}).selectOption('withdraw');
    await writer.getByLabel('Decision reason').fill(last.command.reason);
    await writer.getByRole('button',{name:'Record decision'}).click();
    await expect(writer.getByRole('status')).toHaveText('Evidence decision recorded.');
    await expect(page.getByRole('button',{name:'Download trial scorecard'})).toBeHidden();
  } finally { await writer.close(); }
  await page.clock.setFixedTime(new Date(final));
  await page.getByRole('button',{name:'Show latest'}).click();
  await expect(page.getByRole('status')).toHaveText('Viewing the latest local records.');
  await inspect(page);
  expect(JSON.parse(await download(page,'Download trial scorecard'))).toMatchObject({head:archive.head,
    summary:{comparable:0,status:'incomplete',meanDeltaBrier:null},rows:[{status:'awaiting_scores'}]});
  const backup = await download(page,'Export full backup');
  expect(JSON.parse(backup)).toEqual(archive);
  const clean = await browser.newContext({baseURL:page.url()});
  try {
    const restored = await clean.newPage();
    await openRegister(restored,final);
    await restoreRegister(restored,JSON.parse(backup));
    await cutoff(restored,'22:00');
    await inspect(restored);
    expect(await download(restored,'Download trial scorecard')).toEqual(complete);
  } finally { await clean.close(); }
});

test('inspect the original closure receipt, reopen explicitly and recover earlier evidence in a fresh browser',async ({page,browser}) => {
  test.setTimeout(120000);
  const ledger = await syntheticClosureArchive();
  const original = ledger.events[1].command, closure = ledger.events[3];
  const inspect = async tab => {
    await tab.getByRole('button',{name:'Review closure evidence',exact:true}).click();
    await tab.locator('#closure-rows').getByRole('button',{name:'demo-bear · review 3'}).click();
  };
  const historical = async (tab,hm) => {
    await tab.getByLabel(/View as of/).fill('2026-08-20T'+hm+':00Z');
    await tab.getByRole('button',{name:'Apply cutoff'}).click();
    await expect(tab.getByRole('status')).toContainText('Viewing historical records');
    await inspect(tab);
  };
  await openRegister(page,final); await restoreRegister(page,ledger);
  await historical(page,'22:00');
  await expect(page.locator('#closure-source')).toContainText('Active · used for scoring');
  await expect(page.locator('#closure-source')).toContainText('Worksheet and tape disagree');
  await expect(page.locator('#closure-source')).toContainText('Row 2 · 110');
  await expect(page.locator('#closure-source')).toContainText('Row 3 · 110');
  await expect(page.locator('#closure-receipt')).toContainText(closure.hash);
  await expect(page.getByRole('button',{name:'Reopen reviewed closure'})).toBeHidden();
  const earliest = await download(page,'Download closure evidence report');
  await historical(page,'23:00');
  await expect(page.locator('#closure-source')).toContainText('Withdrawn');
  await page.locator('#closure-source').getByText('Source identity').click();
  await expect(page.locator('#closure-source')).toContainText(closure.command.observationId);
  await page.locator('#closure-source').getByRole('button',{name:'demo-bear · 12h'}).click();
  const receipt = page.locator('#captures [data-observation="12h:'+closure.command.observationId+'"]');
  await expect(receipt).toBeFocused();
  expect((await download(page,await receipt.textContent())).toString()).toBe(original.capture);
  const artifact = page.waitForEvent('download');
  await receipt.locator('..').getByRole('button',{name:/Download source/}).click();
  expect(await readFile(await (await artifact).path())).toEqual(Buffer.from(original.artifact,'base64'));
  await page.getByRole('button',{name:'Show latest'}).click();
  await expect(page.getByRole('status')).toContainText('Viewing the latest');
  await inspect(page);
  await checkAccessibility(page);
  await page.getByLabel('Reopened by (alias)').fill('Synthetic operator');
  await page.getByLabel('Reason for reopening this closure').fill('Compare the original venue and worksheet.');
  await page.getByRole('button',{name:'Reopen reviewed closure'}).click();
  await expect(page.getByRole('status')).toHaveText('Reviewed closure reopened.');
  await expect(page.locator('#follow-log')).toContainText('Compare the original venue and worksheet.');
  const backup = JSON.parse(await download(page,'Export full backup'));
  expect(backup.events.at(-1).command).toMatchObject({type:'reopen',id:'demo-bear',reviewSeq:3});
  const context = await browser.newContext({baseURL:page.url()});
  try {
    const copy = await context.newPage();
    await openRegister(copy,final); await restoreRegister(copy,backup);
    await copy.getByRole('button',{name:'Review closure evidence',exact:true}).click();
    await expect(copy.locator('#closure-summary')).toContainText('0 closed');
    await historical(copy,'22:00');
    expect(await download(copy,'Download closure evidence report')).toEqual(earliest);
  } finally { await context.close(); }
});
