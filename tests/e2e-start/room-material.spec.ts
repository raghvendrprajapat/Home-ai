import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

// D106: tile, sunmica and painting photos in the Room Visualizer. Phone galleries, file managers and chat apps can hand
// over a photo without its file type; such a photo must still be used. Claude-authored builder test, not an
// independent fixture. Expected colours are exact: a solid room (grey 128) and a solid tile photo (rgb 200,40,40).
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('gharplan-e2e-sample', 'fixture'); } catch { /* opaque origins have no storage */ } }); });

async function solid(page: Page, w: number, h: number, colour: string, type: 'image/png' | 'image/jpeg'): Promise<Buffer> {
  const url = await page.evaluate(({ w, h, colour, type }) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = colour; g.fillRect(0, 0, w, h); return c.toDataURL(type, 0.95); }, { w, h, colour, type });
  return Buffer.from(url.split(',')[1]!, 'base64');
}
async function openWithRoom(page: Page) {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/'); await page.getByRole('button', { name: 'Open Room Visualizer', exact: true }).click();
  await page.locator('input.viz-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await solid(page, 600, 400, 'rgb(128,128,128)', 'image/png') });
  const view = page.getByRole('dialog', { name: 'Room photo', exact: true });
  await expect(view.getByTestId('viz-mask')).toBeVisible();
  return view;
}
async function brushMiddle(page: Page, view: ReturnType<Page['getByRole']>) {
  const box = (await view.getByTestId('viz-mask').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 12 }); await page.mouse.up();
}
const centre = (page: Page) => page.getByTestId('viz-result').evaluate(c => { const x = c as HTMLCanvasElement; return Array.from(x.getContext('2d')!.getImageData(Math.floor(x.width / 2), Math.floor(x.height / 2), 1, 1).data); });
const corner = (page: Page) => page.getByTestId('viz-result').evaluate(c => Array.from((c as HTMLCanvasElement).getContext('2d')!.getImageData(2, 2, 1, 1).data));

for (const [label, mimeType, name] of [['a JPG with its type', 'image/jpeg', 'tile.jpg'], ['a photo sent without a file type', '', 'IMG-20261215-WA0007']] as const) {
  test(`D106: ${label} is used as tiles / sunmica, shown, and changes only the chosen area`, async ({ page }) => {
    const view = await openWithRoom(page);
    await brushMiddle(page, view);
    // D108: step 1 (Area) → step 2 (Material).
    await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
    await view.getByRole('button', { name: 'Tiles / sunmica', exact: true }).click();
    const chooser = page.waitForEvent('filechooser');
    await view.getByRole('button', { name: 'Upload a tile, laminate or wallpaper photo', exact: true }).click();
    await (await chooser).setFiles({ name, mimeType, buffer: await solid(page, 1200, 900, 'rgb(200,40,40)', 'image/jpeg') });
    await expect(view.getByText('Chosen: your photo', { exact: true })).toBeVisible();
    await expect(view.getByTestId('viz-pattern-thumb')).toBeVisible();
    await expect(view.getByRole('alert')).toHaveCount(0);
    await view.getByRole('button', { name: 'Show result', exact: true }).click();
    await expect(view.getByTestId('viz-result')).toBeVisible();
    await expect(view.getByRole('button', { name: 'Result', exact: true })).toHaveAttribute('aria-current', 'step');
    // Inside the area the tile colour shows (offline engine keeps the photo's light: grey 128 → shading 1, JPEG ±6);
    // outside it the photo is unchanged.
    const [r, g, b] = await centre(page);
    expect(Math.abs(r! - 200)).toBeLessThanOrEqual(8); expect(Math.abs(g! - 40)).toBeLessThanOrEqual(8); expect(Math.abs(b! - 40)).toBeLessThanOrEqual(8);
    expect((await corner(page)).slice(0, 3)).toEqual([128, 128, 128]);
  });
}

test('D106: a file that is not a picture is refused with a reason, and so is a broken photo', async ({ page }) => {
  const view = await openWithRoom(page);
  await view.getByRole('button', { name: 'Material', exact: true }).click();
  await view.getByRole('button', { name: 'Tiles / sunmica', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await view.getByRole('button', { name: 'Upload a tile, laminate or wallpaper photo', exact: true }).click();
  await (await chooser).setFiles({ name: 'catalogue.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 not a picture') });
  await expect(view.getByRole('alert')).toHaveText('This photo was not used. This file is not a picture. Choose a JPG or PNG photo.');
  const again = page.waitForEvent('filechooser');
  await view.getByRole('button', { name: 'Upload a tile, laminate or wallpaper photo', exact: true }).click();
  await (await again).setFiles({ name: 'broken.jpg', mimeType: '', buffer: Buffer.from('not really a jpeg') });
  await expect(view.getByRole('alert')).toHaveText('This photo was not used. This photo could not be opened. Try another JPG or PNG.');
});

test('D106: a painting photo shows, and "Tap the 4 corners now" opens the corner tool', async ({ page }) => {
  const view = await openWithRoom(page);
  await view.getByRole('button', { name: 'Material', exact: true }).click();
  await view.getByRole('button', { name: 'Painting / frame', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await view.getByRole('button', { name: 'Upload a painting or wall-art photo', exact: true }).click();
  await (await chooser).setFiles({ name: 'painting', mimeType: '', buffer: await solid(page, 800, 600, 'rgb(30,60,160)', 'image/jpeg') });
  await expect(view.getByTestId('viz-picture-thumb')).toBeVisible();
  await expect(view.getByText('Painting chosen.', { exact: true })).toBeVisible();
  await view.getByRole('button', { name: 'Tap the 4 corners now', exact: true }).click();
  // The corners are marked on the photo, so the view goes back to step 1 (Area).
  await expect(view.getByRole('button', { name: 'Area', exact: true })).toHaveAttribute('aria-current', 'step');
  await expect(view.getByRole('button', { name: '4 corners', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(view.getByText('Tap corner 1 of 4.', { exact: true })).toBeVisible();
});
