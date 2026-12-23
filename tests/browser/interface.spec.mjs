import { test, expect, gotoOnce, navigate, checkAccessibility, reveal } from './harness.mjs';
import { examplePacket } from '../../web/example.js';

const PAGES = [['workbench', '/'], ['register', '/registry.html'], ['sample register', '/registry.html?sample'],
  ['route explorer', '/atlas.html'], ['missing page', '/404.html']];
const ready = page => expect(page.getByRole('status').first()).toHaveText(/register ready\./);

for (const [name, path] of PAGES) {
  test('the ' + name + ' passes the accessibility bar in the dark theme with every disclosure open', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await gotoOnce(page, path);
    if (path.startsWith('/registry')) await ready(page);
    const background = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    expect(background).toBe('rgb(12, 21, 24)');
    await page.locator('details').evaluateAll(nodes => { for (const node of nodes) node.open = true; });
    await checkAccessibility(page);
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width).toBe(true);
    }
  });
}

test('a packet printed from the dark theme uses the light palette', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark', media: 'print' });
  await navigate(page);
  expect(await page.locator('.chart-panel').evaluate(node => [getComputedStyle(node).backgroundColor, getComputedStyle(node).color]))
    .toEqual(['rgb(255, 255, 255)', 'rgb(16, 39, 44)']);
});

test('the export menu opens and closes by keyboard, and a choice closes it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await navigate(page);
  const menu = page.locator('#export-menu'), toggle = page.locator('#open-exports');
  await expect(menu).toBeHidden();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button')).toHaveCount(6);
  await expect(page.locator('#export-json')).toBeFocused();
  await checkAccessibility(page);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(toggle).toBeFocused();
  for (const [width, height] of [[320, 700], [390, 844], [1280, 720], [1280, 560], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    await toggle.scrollIntoViewIfNeeded();
    const pending = page.waitForEvent('download');
    const button = await reveal(page, '#export-csv');
    // Both boxes come from one frame, so a page that still scrolls cannot separate them.
    const [box, anchor] = await page.evaluate(() => ['#export-menu', '#open-exports'].map(selector => document.querySelector(selector).getBoundingClientRect().toJSON()));
    // The menu touches its button, below or above it.
    expect(Math.min(Math.abs(box.y - anchor.y - anchor.height), Math.abs(anchor.y - box.y - box.height))).toBeLessThan(12);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    await button.click();
    expect((await pending).suggestedFilename()).toMatch(/\.csv$/);
    await expect(menu).toBeHidden();
  }
});

test('the section navigation follows the reader', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await navigate(page);
  const current = page.locator('.section-nav [aria-current]');
  await expect(current).toHaveText('Overview');
  await page.locator('.section-nav').getByRole('link', { name: 'Evidence' }).click();
  await expect(current).toHaveText('Evidence');
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(current).toHaveText('Field guide');
  await page.evaluate(() => scrollTo(0, 0));
  await expect(current).toHaveText('Overview');
});

test('gridlines are round, distinct and inside the chart for wide, narrow and tiny prices', async ({ page }) => {
  await navigate(page);
  const ticks = () => page.locator('.range-chart text[x="65"]').allTextContents().then(values => values.slice(0, -1));
  expect(await ticks()).toEqual(['60', '80', '100', '120', '140']);
  for (const scale of [632.14, 1180, 1e-7]) {
    await page.evaluate(() => { window.confirm = () => true; });
    await page.locator('#load-demo').click();
    await page.locator('#edit-json').click();
    const packet = JSON.parse(await page.locator('#packet-json').inputValue());
    const near = value => value === null || value === 0 ? value : Number(((100 + (value - 100) / 200) * scale).toPrecision(9));
    packet.reference.price = near(100);
    for (const horizon of packet.horizons) for (const scenario of horizon.scenarios) {
      scenario.lower = near(scenario.lower); scenario.upper = near(scenario.upper);
    }
    // A review is entered apart from research edits, so apply the research first.
    await page.locator('#close-editor').click();
    await page.locator('#packet-file').setInputFiles({ name: 'packet.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(packet)) });
    await expect(page.locator('#notice')).toContainText('Packet imported locally');
    const labels = await ticks();
    expect(labels.length).toBeGreaterThanOrEqual(3);
    // The lines are evenly spaced on screen, so the prices they name must be too.
    const values = labels.map(label => parseFloat(label) * (label.endsWith('K') ? 1000 : 1));
    const gaps = values.slice(1).map((value, index) => value - values[index]);
    for (const gap of gaps) expect(Math.abs(gap / gaps[0] - 1), labels.join(' ')).toBeLessThan(1e-6);
    expect(gaps[0]).toBeGreaterThan(0);
  }
});

test('an empty register explains the first steps, and the sample never writes into it', async ({ page }) => {
  await gotoOnce(page, '/registry.html');
  await ready(page);
  await expect(page.locator('#first-run')).toBeVisible();
  await expect(page.locator('#sample-banner')).toBeHidden();
  await expect(page.locator('.section-nav').getByRole('link', { name: 'Record' })).toBeHidden();
  await page.getByRole('link', { name: 'open the sample register' }).click();
  await expect(page.getByRole('status')).toHaveText('Sample register ready.');
  await expect(page.locator('#sample-banner')).toBeVisible();
  await expect(page.locator('#first-run')).toBeHidden();
  await expect(page.locator('#queue tbody tr')).toHaveCount(12);
  await expect(page.locator('#queue .state-scored')).toHaveCount(3);
  await expect(page.locator('#queue .state-disputed')).toHaveCount(1);
  await page.getByRole('button', { name: 'Inspect study scorecard' }).click();
  await expect(page.locator('#study-progress')).toContainText('Scored 2 of 3');
  await page.getByRole('button', { name: 'Inspect trial scorecard' }).click();
  await expect(page.locator('#trial-progress')).toContainText('1');
  await page.getByRole('button', { name: 'Run source audit' }).click();
  await expect(page.locator('#source-rows tbody tr')).toHaveCount(5);
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Sample register ready.');
  await expect(page.locator('#queue tbody tr')).toHaveCount(12);
  await page.getByRole('link', { name: 'Open your register' }).click();
  await expect(page.getByRole('status')).toHaveText('Local register ready.');
  await expect(page.locator('#queue')).toContainText('No forecasts are registered');
});

test('a damaged stored sample is rebuilt', async ({ page }) => {
  await gotoOnce(page, '/registry.html?sample');
  await expect(page.getByRole('status')).toHaveText('Sample register ready.');
  await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('crypto-research-forecast-register-sample', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const transaction = open.result.transaction('journal', 'readwrite'), store = transaction.objectStore('journal'), current = store.get('current');
      current.onsuccess = () => { current.result.ledger.events[0].hash = 'damaged'; store.put(current.result, 'current'); };
      transaction.oncomplete = () => { open.result.close(); resolve(); };
    };
  }));
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Sample register ready.');
  await expect(page.locator('#queue tbody tr')).toHaveCount(12);
});

test('several sample tabs can open together', async ({ context }) => {
  const pages = await Promise.all([1, 2, 3].map(() => context.newPage()));
  await Promise.all(pages.map(tab => gotoOnce(tab, '/registry.html?sample')));
  for (const tab of pages) await expect(tab.getByRole('status')).toHaveText('Sample register ready.');
});

test('long unbroken names and record IDs never widen a page', async ({ page }) => {
  const fits = async name => {
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name + ' at ' + width).toBeLessThanOrEqual(width);
    }
  };
  await navigate(page);
  const packet = examplePacket(), long = 'x'.repeat(150);
  packet.asset.name = packet.asset.venue = packet.preparedBy = long.slice(0, 80);
  packet.thesis = long;
  for (const source of packet.sources) source.title = source.claim = source.excerpt = long;
  packet.risks = [long];
  packet.unknowns = [long];
  await page.locator('#packet-file').setInputFiles({ name: 'packet.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(packet)) });
  await expect(page.locator('#asset-name')).toHaveText(long.slice(0, 80));
  await page.locator('details').evaluateAll(nodes => { for (const node of nodes) node.open = true; });
  await fits('workbench');
  await gotoOnce(page, '/registry.html?sample');
  await expect(page.getByRole('status')).toHaveText('Sample register ready.');
  for (const name of ['Inspect study scorecard', 'Inspect trial scorecard', 'Run source audit', 'Run coverage audit']) await page.getByRole('button', { name }).click();
  await page.locator('details').evaluateAll(nodes => { for (const node of nodes) node.open = true; });
  await page.evaluate(() => {
    const walker = document.createTreeWalker(document.querySelector('#workspace'), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) walker.currentNode.data = walker.currentNode.data.replace(/sample-[a-z]+/g, 'x'.repeat(64));
  });
  await fits('register');
});

test('the asset diligence route keeps its two evidence lanes apart', async ({ page }) => {
  await gotoOnce(page, '/atlas.html#route=diligence&stage=quant');
  await expect(page.locator('#route-count')).toHaveText('7 stages · 7 handoffs');
  await expect(page.locator('#handoffs')).toContainText('Market regime');
  await expect(page.locator('#handoffs')).toContainText('Fundamentals');
});
