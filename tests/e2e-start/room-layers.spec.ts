import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

// D109: a design with two changes, one on top of the other (paint on the upper band, a tile on the lower band), and
// the record of those changes kept with the option on the device. Claude-authored builder test, not an independent
// fixture. Expected colours are exact inputs: a solid grey room (128), red paint, a solid blue tile photo.
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('gharplan-e2e-sample', 'fixture'); } catch { /* opaque origins have no storage */ } }); });

async function solid(page: Page, w: number, h: number, colour: string, type: 'image/png' | 'image/jpeg'): Promise<Buffer> {
  const url = await page.evaluate(({ w, h, colour, type }) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = colour; g.fillRect(0, 0, w, h); return c.toDataURL(type, 0.95); }, { w, h, colour, type });
  return Buffer.from(url.split(',')[1]!, 'base64');
}
async function band(page: Page, view: ReturnType<Page['getByRole']>, at: number) {
  const box = (await view.getByTestId('viz-mask').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * at); await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * at, { steps: 12 }); await page.mouse.up();
}
const pixel = (page: Page, x: number, y: number) => page.getByTestId('viz-result').evaluate((c, [px, py]) => Array.from((c as HTMLCanvasElement).getContext('2d')!.getImageData(px!, py!, 1, 1).data), [x, y]);
const near = (got: number[], want: [number, number, number], tolerance: number) => got.slice(0, 3).every((v, i) => Math.abs(v - want[i]!) <= tolerance);

test('D109: two changes on top of each other; both show in the result and stay recorded with the kept option', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/'); await page.getByRole('button', { name: 'Open Room Visualizer', exact: true }).click();
  await page.locator('input.viz-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await solid(page, 600, 400, 'rgb(128,128,128)', 'image/png') });
  const view = page.getByRole('dialog', { name: 'Room photo', exact: true });
  await expect(view.getByTestId('viz-mask')).toBeVisible();
  // Change 1: the upper band is a wall, painted red.
  await band(page, view, 0.25);
  await view.getByRole('button',{name:'Wall',exact:true}).click();
  await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
  await view.getByLabel('Custom colour', { exact: true }).fill('#ff0000');
  await view.getByRole('button', { name: 'Show result', exact: true }).click();
  await expect(view.getByText('This design has 1 of 6 changes. Keep it first if you may want it later.', { exact: true })).toBeVisible();
  // Change 2 on top: the lower band is the floor, with a blue tile photo.
  await view.getByRole('button', { name: 'Add another change on top', exact: true }).click();
  await expect(view.getByRole('button', { name: 'Area', exact: true })).toHaveAttribute('aria-current', 'step');
  await expect(view.getByTestId('viz-layers')).toContainText('Now mark the next area. The changes you made stay in the photo (1 so far).');
  await expect(view.getByRole('button', { name: 'Undo area change', exact: true })).toBeDisabled();
  await band(page, view, 0.8);
  await view.getByRole('button',{name:'Floor',exact:true}).click();
  await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
  await view.getByRole('button', { name: 'Tiles / sunmica', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await view.getByRole('button', { name: 'Upload a tile, laminate or wallpaper photo', exact: true }).click();
  await (await chooser).setFiles({ name: 'tile.jpg', mimeType: 'image/jpeg', buffer: await solid(page, 800, 800, 'rgb(40,60,200)', 'image/jpeg') });
  await expect(view.getByTestId('viz-pattern-thumb')).toBeVisible();
  await view.getByRole('button', { name: 'Show result', exact: true }).click();
  await expect(view.getByText('This design has 2 of 6 changes. Keep it first if you may want it later.', { exact: true })).toBeVisible();
  // Upper band (photo y 100) is still red, lower band (y 320) is the tile, a corner is the untouched grey photo.
  expect(near(await pixel(page, 300, 100), [255, 0, 0], 8), 'upper band red').toBe(true);
  expect(near(await pixel(page, 300, 320), [40, 60, 200], 8), 'lower band tile').toBe(true);
  expect((await pixel(page, 2, 2)).slice(0, 3)).toEqual([128, 128, 128]);
  // Keep it; reopen it from the device: the option comes back with its two changes.
  await view.getByRole('button', { name: 'Keep as option', exact: true }).click();
  await expect(view.getByTestId('viz-session-note')).toBeVisible();
  await view.getByRole('button', { name: 'Close room photo', exact: true }).click();
  const recent = page.getByRole('region', { name: 'Recent room photos' }); await expect(recent).toBeVisible();
  await recent.locator('.room-recent-open').first().click();
  await expect(view.getByRole('button', { name: 'Result', exact: true })).toHaveAttribute('aria-current', 'step');
  await expect(view.getByText('This design has 2 of 6 changes. Keep it first if you may want it later.', { exact: true })).toBeVisible();
});

test('D109: "Start again from the original photo" drops the earlier changes', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/'); await page.getByRole('button', { name: 'Open Room Visualizer', exact: true }).click();
  await page.locator('input.viz-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await solid(page, 600, 400, 'rgb(128,128,128)', 'image/png') });
  const view = page.getByRole('dialog', { name: 'Room photo', exact: true });
  await band(page, view, 0.25);
  await view.getByRole('button', { name: 'Wall', exact: true }).click();
  await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
  await view.getByLabel('Custom colour', { exact: true }).fill('#ff0000');
  await view.getByRole('button', { name: 'Show result', exact: true }).click();
  await view.getByRole('button', { name: 'Add another change on top', exact: true }).click();
  await view.getByRole('button', { name: 'Start again from the original photo', exact: true }).click();
  await expect(view.getByTestId('viz-layers')).toHaveCount(0);
  await band(page, view, 0.8);
  await view.getByRole('button', { name: 'Wall', exact: true }).click();
  await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
  await view.getByLabel('Custom colour', { exact: true }).fill('#00ff00');
  await view.getByRole('button', { name: 'Show result', exact: true }).click();
  await expect(view.getByText('This design has 1 of 6 changes. Keep it first if you may want it later.', { exact: true })).toBeVisible();
  expect((await pixel(page, 300, 100)).slice(0, 3)).toEqual([128, 128, 128]);
  expect(near(await pixel(page, 300, 320), [0, 255, 0], 8), 'lower band green').toBe(true);
});
