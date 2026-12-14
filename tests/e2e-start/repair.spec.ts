import { test, expect } from '@playwright/test';

// D101 Home repair check (fourth start-screen section), HR01: the empty shell. No AI request is made anywhere here.
// Claude-authored builder test, not an independent fixture.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('gharplan-e2e-sample', 'fixture'); localStorage.setItem('gharplan-low-walls', '0'); } catch { /* opaque origins have no storage */ } }); });

const start = (page: import('@playwright/test').Page) => page.getByRole('heading', { name: 'What would you like to do?', exact: true });

test('HR01: the start screen shows four cards, in order, and the Home repair check card opens its own page', async ({ page }) => {
  await page.goto('/'); await expect(start(page)).toBeVisible();
  await expect(page.locator('.start-card')).toHaveCount(4);
  await expect(page.locator('.start-card h2')).toHaveText(['Room Visualizer', 'AI Redesign', 'Home repair check', 'Home Planner']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  expect((await page.getByRole('button', { name: 'Open Home repair check', exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await page.getByRole('button', { name: 'Open Home repair check', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Home repair check', level: 1 })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Steps', exact: true }).getByRole('listitem')).toHaveText(['Photos', 'Details', 'Check', 'Report']);
  await expect(page.getByRole('heading', { name: 'My checks', level: 2 })).toBeVisible();
  await expect(page.getByText('No checks yet', { exact: false })).toBeVisible();
});

test('HR01: the Home button and the browser Back button both return to the start screen', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Open Home repair check', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Home repair check', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the start screen', exact: true }).click();
  await expect(start(page)).toBeVisible();
  await page.getByRole('button', { name: 'Open Home repair check', exact: true }).click();
  await page.goBack(); await expect(start(page)).toBeVisible();
});

test('HR01: Hindi shows the Hindi card and page texts', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'हिन्दी', exact: true }).click();
  await page.getByRole('button', { name: 'घर की मरम्मत जाँच खोलें', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'घर की मरम्मत जाँच', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'मेरी जाँचें', level: 2 })).toBeVisible();
  await expect(page.getByRole('list', { name: 'चरण', exact: true }).getByRole('listitem')).toHaveText(['फ़ोटो', 'जानकारी', 'जाँच', 'रिपोर्ट']);
});
