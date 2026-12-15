import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

// D105: the Room Visualizer's photo tool downloads its own code file when a photo is chosen. When that download fails
// the page must offer a working way out: "Try again" for a network failure, "Reload page" when the site was updated
// after this page opened (the old code file no longer exists). Claude-authored builder test, not an independent fixture.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('gharplan-e2e-sample', 'fixture'); } catch { /* opaque origins have no storage */ } }); });

const CHUNK = '**/assets/VisualizerView-*.js';
async function roomPng(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const g = c.getContext('2d')!; g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, 600, 400); return c.toDataURL('image/png'); });
  return Buffer.from(url.split(',')[1]!, 'base64');
}
async function openVisualizer(page: Page) {
  await page.goto('/'); await page.getByRole('button', { name: 'Open Room Visualizer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Choose room photo', exact: true })).toBeVisible();
}
const choosePhoto = async (page: Page) => page.locator('input.viz-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await roomPng(page) });

test('D105: a failed photo tool download offers Try again, which downloads again and opens the tool', async ({ page }) => {
  await openVisualizer(page);
  let blocked = 0;
  await page.route(CHUNK, route => { if (blocked++ === 0) return route.abort('internetdisconnected'); return route.fallback(); });
  await choosePhoto(page);
  await expect(page.getByRole('alert')).toHaveText('The photo tool could not load. Check your internet and try again.');
  await expect(page.getByRole('button', { name: 'Reload page', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Room photo', exact: true })).toBeVisible();
  expect(blocked).toBeGreaterThanOrEqual(2);
});

test('D105: a page older than the site (its code file is gone) is told to reload, and Reload page reloads it', async ({ page }) => {
  await openVisualizer(page);
  // The deploy that replaced this page: its code file is gone, and the site's page names a different main script.
  await page.route(CHUNK, route => route.fulfill({ status: 404, body: 'Not found' }));
  await page.route('**/', async route => {
    if (route.request().resourceType() !== 'fetch') return route.fallback();
    const response = await route.fetch(), html = await response.text();
    expect(html).toMatch(/\/assets\/index-[\w-]+\.js/);
    await route.fulfill({ response, body: html.replace(/\/assets\/index-[\w-]+\.js/, '/assets/index-NEWERDEPLOY.js') });
  });
  await choosePhoto(page);
  await expect(page.getByRole('alert')).toHaveText('GharPlan has a new version. Reload the page to open the photo tool. Save your drawing first if you changed it.');
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toHaveCount(0);
  await page.unrouteAll({ behavior: 'wait' });
  const reloaded = page.waitForEvent('load');
  await page.getByRole('button', { name: 'Reload page', exact: true }).click();
  await reloaded;
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
