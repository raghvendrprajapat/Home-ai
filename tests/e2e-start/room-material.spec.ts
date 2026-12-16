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
    // D111: what the area is comes first, on step 1; a floor starts on tiles / sunmica.
    await view.getByRole('button', { name: 'Floor', exact: true }).click();
    await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
    await expect(view.getByRole('button', { name: 'Tiles / sunmica', exact: true })).toHaveAttribute('aria-pressed', 'true');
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
  await view.getByRole('button', { name: 'Wall', exact: true }).click();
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
  await view.getByRole('button', { name: 'Wall', exact: true }).click();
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


/** Two-colour tile photo: left half red, right half blue, so the colour changes every half tile on the result. */
async function halfTile(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 200; c.height = 200; const g = c.getContext('2d')!; g.fillStyle = 'rgb(200,40,40)'; g.fillRect(0, 0, 100, 200); g.fillStyle = 'rgb(40,40,200)'; g.fillRect(100, 0, 100, 200); return c.toDataURL('image/png'); });
  return Buffer.from(url.split(',')[1]!, 'base64');
}
/** Mean distance between colour changes along photo row 200, x 190…530 (inside the 4-corner area x 180…540). */
const halfPeriod = (page: Page) => page.getByTestId('viz-result').evaluate(c => {
  const d = (c as HTMLCanvasElement).getContext('2d')!.getImageData(190, 200, 340, 1).data, changes: number[] = [];
  let last = d[0]! > d[2]!;
  for (let x = 1; x < 340; x++) { const red = d[x * 4]! > d[x * 4 + 2]!; if (red !== last) changes.push(x); last = red; }
  return changes.length < 2 ? 0 : (changes.at(-1)! - changes[0]!) / (changes.length - 1);
});

test('D111: what the area is is chosen on step 1 and changes the picture: tiles are drawn at real size for the surface', async ({ page }) => {
  const view = await openWithRoom(page);
  // Step 1 asks what the area is first; 8 buttons, two per row on a 360 px phone, none chosen.
  const surfaces = view.getByRole('group', { name: 'What are you choosing?', exact: true });
  await expect(surfaces.getByRole('button')).toHaveText(['Wall', 'Floor', 'Ceiling', 'Wardrobe', 'Kitchen cabinets', 'Door', 'Furniture', 'Something else']);
  await expect(surfaces.locator('button[aria-pressed=true]')).toHaveCount(0);
  const boxes = await surfaces.getByRole('button').evaluateAll(list => list.map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
  expect(new Set(boxes.map(b => b[0])).size).toBe(2);
  for (const [, right] of boxes) expect(right).toBeLessThanOrEqual(360);
  await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
  await expect(view.getByRole('alert')).toHaveText('First choose what this area is: wall, floor, ceiling…');
  // A floor suggests the 4 corners; the button picks that tool.
  await surfaces.getByRole('button', { name: 'Floor', exact: true }).click();
  await expect(view.getByTestId('viz-corner-tip')).toContainText('Floor: tap its 4 corners');
  await view.getByTestId('viz-corner-tip').getByRole('button', { name: 'Use 4 corners', exact: true }).click();
  await expect(view.getByRole('button', { name: '4 corners', exact: true })).toHaveAttribute('aria-pressed', 'true');
  // Corners at x 30 % / 90 % and y 30 % / 70 % of the 600 × 400 photo (clear of the zoom buttons and the zoom label):
  // x 180…540, so the area is 360 photo pixels wide; row 200 is inside it.
  const box = (await view.getByTestId('viz-mask').boundingBox())!;
  for (const [fx, fy] of [[0.3, 0.3], [0.9, 0.3], [0.9, 0.7], [0.3, 0.7]] as const) await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await expect(view.getByText('Corners set. Patterns and pictures follow this perspective.', { exact: true })).toBeVisible();
  await expect(view.getByTestId('viz-corner-tip')).toHaveCount(0);
  await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
  // Step 2 names the surface and starts a floor on tiles / sunmica.
  await expect(view.getByTestId('viz-surface-chosen')).toContainText('Changing: Floor');
  await expect(view.getByRole('button', { name: 'Tiles / sunmica', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const chooser = page.waitForEvent('filechooser');
  await view.getByRole('button', { name: 'Upload a tile, laminate or wallpaper photo', exact: true }).click();
  await (await chooser).setFiles({ name: 'tile.png', mimeType: 'image/png', buffer: await halfTile(page) });
  await expect(view.getByTestId('viz-pattern-thumb')).toBeVisible();
  // A floor tile starts at 2 ft; the width is assumed until typed, and the screen says so.
  await expect(view.getByRole('group', { name: 'Width of one tile in your photo', exact: true }).getByRole('button', { name: '2 ft', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const note = view.getByTestId('viz-size-note');
  await expect(note).toHaveText('Not entered: about 10 ft is assumed, so the size is a guess. Enter the real width for real-size tiles. One tile = 2 ft (610 mm).');
  const width = view.getByLabel('Width between the corners, left to right (Floor), in feet', { exact: true });
  await width.fill('abc');
  await expect(note).toContainText('Enter feet as a number, like 10 or 12.5.');
  // 10 ft wide, 2 ft tiles: one tile = 360 × 609.6 / 3048 = 72 px, so the colour changes every 36 px.
  await width.fill('10');
  await expect(note).toHaveText('Drawn for a 10 ft wide area. One tile = 2 ft (610 mm).');
  await view.getByRole('button', { name: 'Show result', exact: true }).click();
  await expect(view.getByTestId('viz-result')).toBeVisible();
  expect(Math.abs(await halfPeriod(page) - 36)).toBeLessThanOrEqual(2);
  // The same floor typed as 20 ft wide: tiles half the size (colour change every 18 px).
  await view.getByRole('button', { name: 'Try another material', exact: true }).click();
  await width.fill('20');
  await view.getByRole('button', { name: 'Show result', exact: true }).click();
  expect(Math.abs(await halfPeriod(page) - 18)).toBeLessThanOrEqual(2);
  // Choosing Wall instead (step 1): paint first; its tiles start at 1 ft, so at 10 ft they are half the floor's (18 px).
  await view.getByRole('button', { name: 'Try another material', exact: true }).click();
  await view.getByRole('button', { name: 'Change what this area is', exact: true }).click();
  await surfaces.getByRole('button', { name: 'Wall', exact: true }).click();
  await expect(view.getByTestId('viz-corner-tip')).toHaveCount(0);
  await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
  await expect(view.getByTestId('viz-surface-chosen')).toContainText('Changing: Wall');
  await expect(view.getByRole('button', { name: 'Paint colour', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await view.getByRole('button', { name: 'Tiles / sunmica', exact: true }).click();
  await expect(view.getByRole('button', { name: '1 ft', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await view.getByLabel('Width between the corners, left to right (Wall), in feet', { exact: true }).fill('10');
  await view.getByRole('button', { name: 'Show result', exact: true }).click();
  expect(Math.abs(await halfPeriod(page) - 18)).toBeLessThanOrEqual(2);
});
