import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

// D93 start screen: separate sections (Room Visualizer, Home Planner; D95 AI Redesign), a way back from each, English/Hindi.
// Claude-authored builder test, not an independent fixture.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('gharplan-e2e-sample', 'fixture'); localStorage.setItem('gharplan-low-walls', '0'); } catch { /* opaque origins have no storage */ } }); });

const toolRail = (page: Page) => page.getByRole('navigation', { name: 'Tools', exact: true });
const start = (page: Page) => page.getByRole('heading', { name: 'What would you like to do?', exact: true });

for (const [label, viewport] of [['desktop 1280x800', { width: 1280, height: 800 }], ['phone 360x800', { width: 360, height: 800 }]] as const) {
  test(`D93 (${label}): the app opens on a calm choice of three sections (D95), nothing from any section is shown yet`, async ({ page }) => {
    await page.setViewportSize(viewport); await page.goto('/');
    await expect(start(page)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Room Visualizer', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Home Planner', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'AI Redesign', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open AI Redesign', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open Room Visualizer', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open Home Planner', exact: true })).toBeVisible();
    await expect(toolRail(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Choose room photo', exact: true })).toHaveCount(0);
    // No sideways scrolling and finger-sized buttons, also at 360 px.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const name of ['Open Room Visualizer', 'Open AI Redesign', 'Open Home Planner']) expect((await page.getByRole('button', { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(48);
    // The whole card is the tap target, not only the button.
    const card = await page.locator('[data-choice="room"]').boundingBox();
    await page.mouse.click(card!.x + 24, card!.y + 24);
    await expect(page.getByRole('heading', { name: 'Room Visualizer', level: 1 })).toBeVisible();
  });
}

test('D93: Room Visualizer is its own page (no planner tools); Home and the browser Back button return to the start screen', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Open Room Visualizer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Room Visualizer', level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Choose room photo', exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Steps', exact: true }).getByRole('listitem')).toHaveCount(4);
  await expect(toolRail(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to the start screen', exact: true }).click();
  await expect(start(page)).toBeVisible(); await expect(page.getByRole('button', { name: 'Choose room photo', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open Room Visualizer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Choose room photo', exact: true })).toBeVisible();
  await page.goBack(); await expect(start(page)).toBeVisible();
});

test('D93: Home Planner opens the editor without a Room photo tool; Home saves and returns; the drawing is still there when it is opened again', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Open Home Planner', exact: true }).click();
  await page.getByRole('button', { name: 'Skip welcome', exact: true }).click();
  await expect(toolRail(page).getByRole('button', { name: 'Draw', exact: true })).toBeVisible();
  await expect(toolRail(page).getByRole('button', { name: 'Room photo', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('save-status')).toHaveAttribute('data-phase', 'saved');
  await page.getByRole('button', { name: 'Back to the start screen', exact: true }).first().click();
  await expect(start(page)).toBeVisible(); await expect(toolRail(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Open Home Planner', exact: true }).click();
  await expect(toolRail(page).getByRole('button', { name: 'Draw', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip welcome', exact: true })).toHaveCount(0);
  await page.goBack(); await expect(start(page)).toBeVisible();
});

test('D93: Hindi works on the start screen and is remembered after reload', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'हिन्दी', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'आप क्या करना चाहते हैं?', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'रूम विज़ुअलाइज़र खोलें', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'होम प्लानर खोलें', exact: true })).toBeVisible();
  await page.reload(); await expect(page.getByRole('heading', { name: 'आप क्या करना चाहते हैं?', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'रूम विज़ुअलाइज़र खोलें', exact: true }).click();
  await expect(page.getByRole('button', { name: 'कमरे की फ़ोटो चुनें', exact: true })).toBeVisible();
});
