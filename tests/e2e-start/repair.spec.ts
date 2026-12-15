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

// ---- HR07: the Photos step (real browser: decode, canvas, JPEG encode). Claude-authored builder tests. ----
type P = import('@playwright/test').Page;
/** A JPEG made in the browser: a gradient with light noise, `w` × `h`, as bytes. */
const jpeg = async (page: P, w: number, h: number, noise = 0, quality = .92) => Buffer.from((await page.evaluate(({ w, h, noise, quality }) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, w, h); grad.addColorStop(0, '#d04030'); grad.addColorStop(1, '#3050d0'); g.fillStyle = grad; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; for (let i = 0; i < 40; i++) g.fillRect((i * 97) % w, (i * 53) % h, 30, 12);
  if (noise) { const d = g.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - .5) * noise; d.data[i] = d.data[i]! + n; d.data[i + 1] = d.data[i + 1]! + n; d.data[i + 2] = d.data[i + 2]! + n; } g.putImageData(d, 0, 0); }
  return c.toDataURL('image/jpeg', quality);
}, { w, h, noise, quality })).split(',')[1]!, 'base64');
const file = (buffer: Buffer, name = 'photo.jpg') => ({ name, mimeType: 'image/jpeg', buffer });
async function openRepair(page: P) { await page.goto('/'); await page.getByRole('button', { name: 'Open Home repair check', exact: true }).click(); await expect(page.getByTestId('repair-photos')).toBeVisible(); }
/** Reads the bytes behind a thumbnail's blob URL: the JPEG that would be sent. */
const thumbBytes = (page: P, index: number) => page.getByTestId('repair-photo-thumb').nth(index).getByRole('img').evaluate(async (img: HTMLImageElement) => {
  const bytes = new Uint8Array(await (await fetch(img.src)).arrayBuffer());
  const has = (s: string) => { for (let i = 0; i + s.length <= bytes.length; i++) { let k = 0; while (k < s.length && bytes[i + k] === s.charCodeAt(k)) k++; if (k === s.length) return true; } return false; };
  let app1 = false; for (let i = 2; i + 4 < bytes.length && !(bytes[i] === 0xFF && bytes[i + 1] === 0xDA); ) { if (bytes[i] !== 0xFF) { i++; continue; } if (bytes[i + 1] === 0xE1) app1 = true; i += 2 + ((bytes[i + 2]! << 8) | bytes[i + 3]!); }
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })); const size = { w: bitmap.width, h: bitmap.height }; bitmap.close();
  return { length: bytes.length, soi: bytes[0] === 0xFF && bytes[1] === 0xD8, exifText: has('Exif'), gpsText: has('GPS'), app1, ...size };
});

test('HR07: choosing 2 photos shows 2 thumbnails and "2 of 3 photos"', async ({ page }) => {
  await openRepair(page);
  await page.getByTestId('repair-photo-choose').setInputFiles([file(await jpeg(page, 800, 600), 'one.jpg'), file(await jpeg(page, 900, 500), 'two.jpg')]);
  await expect(page.getByTestId('repair-photo-thumb')).toHaveCount(2);
  await expect(page.getByTestId('repair-photo-count')).toHaveText('2 of 3 photos');
  await expect(page.getByTestId('repair-photo-errors')).toHaveCount(0);
});

test('HR07: choosing 4 photos keeps 3 and shows the message', async ({ page }) => {
  await openRepair(page);
  const files = []; for (let i = 0; i < 4; i++) files.push(file(await jpeg(page, 640 + i * 20, 480), `p${i}.jpg`));
  await page.getByTestId('repair-photo-choose').setInputFiles(files);
  await expect(page.getByTestId('repair-photo-thumb')).toHaveCount(3);
  await expect(page.getByTestId('repair-photo-too-many')).toHaveText('Only 3 photos are kept. The extra photos were left out.');
  await expect(page.getByTestId('repair-photo-count')).toHaveText('3 of 3 photos');
});

test('HR07: a too-small photo gets its own message and the good photo stays; a PDF is refused', async ({ page }) => {
  await openRepair(page);
  await page.getByTestId('repair-photo-choose').setInputFiles([file(await jpeg(page, 800, 600), 'good.jpg'), file(await jpeg(page, 200, 200), 'tiny.jpg')]);
  await expect(page.getByTestId('repair-photo-thumb')).toHaveCount(1);
  await expect(page.getByTestId('repair-photo-errors')).toContainText('tiny.jpg');
  await expect(page.getByTestId('repair-photo-errors')).toContainText('at least 320 pixels');
  await page.getByTestId('repair-photo-camera').setInputFiles({ name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(page.getByTestId('repair-photo-errors')).toContainText('Choose a JPEG, PNG or WebP photo.');
  await expect(page.getByTestId('repair-photo-thumb')).toHaveCount(1);
});

test('HR07: a big photo is made smaller on the device: long edge ≤ 1568 and ≤ 900 KB', async ({ page }) => {
  await openRepair(page);
  await page.getByTestId('repair-photo-choose').setInputFiles(file(await jpeg(page, 3200, 2400, 20, .95), 'big.jpg'));
  await expect(page.getByTestId('repair-photo-thumb')).toHaveCount(1, { timeout: 30_000 });
  const r = await thumbBytes(page, 0);
  expect(r.soi).toBe(true);
  expect(Math.max(r.w, r.h)).toBeLessThanOrEqual(1568);
  expect(r.length).toBeLessThanOrEqual(900 * 1024);
  expect(r.w / r.h).toBeCloseTo(4 / 3, 1);
});

test('HR07: EXIF and GPS in the chosen photo never reach the prepared photo', async ({ page }) => {
  await openRepair(page);
  const plain = await jpeg(page, 800, 600);
  const text = (s: string) => [...s].map(c => c.charCodeAt(0));
  const payload = Buffer.from([...text('Exif'), 0, 0, 0x4D, 0x4D, 0, 0x2A, 0, 0, 0, 8, ...text('GPS 28.6139N 77.2090E')]);
  const app1 = Buffer.concat([Buffer.from([0xFF, 0xE1, (payload.length + 2) >> 8, (payload.length + 2) & 255]), payload]);
  const withExif = Buffer.concat([plain.subarray(0, 2), app1, plain.subarray(2)]);
  // the test photo really has EXIF and GPS bytes, so the check below is not empty
  expect(withExif.includes(Buffer.from('Exif'))).toBe(true);expect(withExif.includes(Buffer.from('GPS 28.6139N'))).toBe(true);
  await page.getByTestId('repair-photo-choose').setInputFiles(file(withExif, 'geo.jpg'));
  await expect(page.getByTestId('repair-photo-thumb')).toHaveCount(1);
  const r = await thumbBytes(page, 0);
  expect(r.soi).toBe(true);
  expect(r.app1).toBe(false);expect(r.exifText).toBe(false);expect(r.gpsText).toBe(false);
});

test('HR07: the same file twice shows the "same file" hint; remove and move buttons are 48 px and work; no sideways scroll', async ({ page }) => {
  await openRepair(page);
  const same = await jpeg(page, 800, 600);
  await page.getByTestId('repair-photo-choose').setInputFiles([file(same, 'a.jpg'), file(same, 'b.jpg')]);
  await expect(page.getByTestId('repair-photo-thumb')).toHaveCount(2);
  await expect(page.getByText('Two photos are the same file.')).toHaveCount(2);
  for (const name of ['Move photo 1 later', 'Remove photo 1']) expect((await page.getByRole('button', { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.getByRole('button', { name: 'Remove photo 1', exact: true }).click();
  await expect(page.getByTestId('repair-photo-thumb')).toHaveCount(1);
  await expect(page.getByText('Two photos are the same file.')).toHaveCount(0);
  await expect(page.getByTestId('repair-photo-count')).toHaveText('1 of 3 photos');
});

test('HR07: Hindi labels, and nothing is sent to a server', async ({ page }) => {
  const requests: string[] = []; page.on('request', r => { if (r.url().includes('/api/')) requests.push(r.url()); });
  await page.goto('/'); await page.getByRole('button', { name: 'हिन्दी', exact: true }).click();
  await page.getByRole('button', { name: 'घर की मरम्मत जाँच खोलें', exact: true }).click();
  await expect(page.getByRole('button', { name: 'फ़ोटो लें', exact: true })).toBeVisible();
  await page.getByTestId('repair-photo-choose').setInputFiles(file(await jpeg(page, 800, 600), 'a.jpg'));
  await expect(page.getByTestId('repair-photo-count')).toHaveText('3 में से 1 फ़ोटो');
  expect(requests).toEqual([]);
});
