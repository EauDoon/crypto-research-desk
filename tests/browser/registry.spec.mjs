import { readFile } from 'node:fs/promises';
import { test, expect, gotoOnce, checkAccessibility } from './harness.mjs';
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
  const bundle = await download(page, 'Export packet bundle');
  const opened = context.waitForEvent('page');
  await page.getByRole('link', { name: /Open forecast register/ }).click();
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
  await expect(register.locator('#reviews')).toContainText('Evidence changed');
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
    await expect(restored.locator('#queue')).toContainText('No forecasts');
    await restored.getByLabel(/Register backup JSON/).setInputFiles(jsonFile('backup.json', backup));
    await restored.getByRole('button', { name: 'Restore backup' }).click();
    await expect(restored.getByRole('status')).toHaveText('Backup verified and restored.');
    await restored.reload();
    await expect(restored.locator('#reviews')).toContainText('Evidence changed');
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
