import { test, expect } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

// D95/D96 AI Redesign (third start-screen section) in AI test mode, against an in-test stand-in for /api/room-ai/design
// (page.route). No request ever reaches OpenAI: the "AI result" is a solid red JPEG made in the page.
// Claude-authored builder test, not an independent fixture.
const CODE = 'owner-code-2026', W = 768, H = 512;
// D96: the short side must be at least 512 px. aiSize(768, 512) = 992 × 672: 768 × 512 has 393 216 px, below OpenAI's
// 655 360 minimum, so it is scaled up by √(655 360 / 393 216) ≈ 1.291 to about 991.5 × 661 and rounded up to multiples
// of 16 (992 × 672), the same numbers as aiSize(600, 400) in tests/e2e-ai-test/room-ai-test.spec.ts.
const AIW = 992, AIH = 672;
interface Part { readonly name: string; readonly filename: string | null; readonly type: string | null; readonly data: Buffer }
function multipart(body: Buffer, contentType: string): Part[] {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/.exec(contentType)!, marker = Buffer.from(`--${boundary[1] ?? boundary[2]}`), out: Part[] = [];
  let at = body.indexOf(marker);
  while (at >= 0) {
    const begin = at + marker.length; if (body.subarray(begin, begin + 2).toString() === '--') break;
    const next = body.indexOf(marker, begin), chunk = body.subarray(begin + 2, next - 2), split = chunk.indexOf('\r\n\r\n'), head = chunk.subarray(0, split).toString('utf8');
    out.push({ name: /name="([^"]*)"/.exec(head)![1]!, filename: /filename="([^"]*)"/.exec(head)?.[1] ?? null, type: /content-type:\s*([^\r\n]+)/i.exec(head)?.[1] ?? null, data: Buffer.from(chunk.subarray(split + 4)) });
    at = next;
  }
  return out;
}
/** Width and height from a JPEG's first SOF marker. */
function jpegSize(file: Buffer): [number, number] {
  let at = 2;
  while (at < file.length) {
    const marker = file[at + 1]!, length = file.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [file.readUInt16BE(at + 7), file.readUInt16BE(at + 5)];
    at += 2 + length;
  }
  throw new Error('no SOF');
}
async function picture(page: Page, kind: 'room' | 'ai'): Promise<Buffer> {
  const url = await page.evaluate(({ kind, w, h, aw, ah }) => {
    const c = document.createElement('canvas'); c.width = kind === 'ai' ? aw : w; c.height = kind === 'ai' ? ah : h; const g = c.getContext('2d')!;
    if (kind === 'room') { g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgb(60,70,80)'; g.fillRect(0, h * .8, w, h * .2); return c.toDataURL('image/png'); }
    g.fillStyle = 'rgb(200,30,30)'; g.fillRect(0, 0, aw, ah); return c.toDataURL('image/jpeg', .95);
  }, { kind, w: W, h: H, aw: AIW, ah: AIH });
  return Buffer.from(url.split(',')[1]!, 'base64');
}
async function fakeDesign(page: Page, answer: (code: string) => { status: number; body: unknown }) {
  const seen: { code: string; parts: Part[] }[] = [];
  await page.route('**/api/room-ai/design', async (route: Route) => {
    const request = route.request(), code = request.headers()['x-room-ai-code'] ?? '';
    seen.push({ code, parts: multipart(request.postDataBuffer()!, request.headers()['content-type']!) });
    const { status, body } = answer(code);
    await route.fulfill({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  });
  return seen;
}
const openRedesign = async (page: Page) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Open AI Redesign', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'AI Redesign', level: 1 })).toBeVisible();
};

for (const [label, viewport] of [['phone 360x800', { width: 360, height: 800 }], ['desktop 1280x800', { width: 1280, height: 800 }]] as const) {
  test(`D95 (${label}): photo → choices → private code → consent → ONE design request → before/after result; Home goes back`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openRedesign(page);
    const result = await picture(page, 'ai'), seen = await fakeDesign(page, code => code === CODE ? { status: 200, body: { ok: true, image: result.toString('base64'), width: AIW, height: AIH } } : { status: 401, body: { ok: false, code: 'WRONG_CODE' } });
    await page.getByTestId('design-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await picture(page, 'room') });
    await expect(page.getByRole('img', { name: 'Your photo' })).toBeVisible();
    await page.getByText('Outside of a building', { exact: true }).click();
    await page.getByText('Villa', { exact: true }).click();
    await page.getByText('Tropical', { exact: true }).click();
    await page.getByText('Bright & airy', { exact: true }).click();
    await expect(page.getByTestId('design-style-description')).toBeVisible();
    await page.getByText('Sage & Cream', { exact: true }).click();
    await page.getByText('Creative', { exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const name of ['Villa', 'Tropical']) expect((await page.getByText(name, { exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.getByText('My own style', { exact: true }).click();
    await page.getByRole('textbox', { name: /Describe your style/ }).fill('teak wood gate & jaali <b>');
    await page.getByRole('button', { name: 'Make design', exact: true }).click();
    await page.getByRole('textbox', { name: 'Private AI code' }).fill(CODE);
    await page.getByRole('button', { name: 'Use this code', exact: true }).click();
    await expect(page.getByTestId('ai-consent')).toContainText('sends the picture, the area you marked, the choices you picked and any extra words you typed to OpenAI');
    expect(seen).toHaveLength(0);
    await page.getByRole('button', { name: 'I agree, continue', exact: true }).click();
    await expect(page.getByTestId('design-result')).toBeVisible();
    expect(seen).toHaveLength(1);
    const { code, parts } = seen[0]!, field = (name: string) => parts.find(p => p.name === name)?.data.toString('utf8');
    expect(code).toBe(CODE);
    expect(parts.map(p => p.name)).toEqual(['room', 'mode', 'space', 'style', 'strictness', 'custom', 'mood', 'palette']);
    // The words are sent as typed (the server cleans them); the server test checks the cleaning.
    expect([field('mode'), field('space'), field('style'), field('strictness'), field('custom'), field('mood'), field('palette')]).toEqual(['exterior', 'villa', 'custom', 'creative', 'teak wood gate & jaali <b>', 'airy', 'sage-cream']);
    const room = parts[0]!;
    expect([room.filename, room.type]).toEqual(['room.jpg', 'image/jpeg']);
    expect(jpegSize(room.data)).toEqual([AIW, AIH]);
    // The answer is shown over the photo's own frame (768 × 512 shape) and its pixels really are the red AI picture.
    const frame = (await page.getByTestId('design-compare').boundingBox())!;
    expect(Math.abs(frame.width / frame.height - W / H)).toBeLessThan(.02);
    const red = await page.getByTestId('design-image').evaluate((img: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = 4; c.height = 4; const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 4, 4); return [...g.getImageData(1, 1, 1, 1).data.slice(0, 3)]; });
    expect(Math.abs(red[0]! - 200) + Math.abs(red[1]! - 30) + Math.abs(red[2]! - 30)).toBeLessThan(30);
    // D96 keyboard: arrows move 5 %, Shift+arrow 25 %.
    const slider = page.getByRole('slider', { name: 'Before and after divider' });
    await slider.focus(); await page.keyboard.press('ArrowRight');
    await expect(slider).toHaveAttribute('aria-valuenow', '55');
    await page.keyboard.press('Shift+ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuenow', '30');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Side by side shows both pictures next to each other (or one above the other on a phone); full screen fills the window.
    await page.getByText('Side by side', { exact: true }).click();
    await expect(page.getByTestId('design-side').getByRole('img')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.getByText('Slider', { exact: true }).click();
    await page.getByRole('button', { name: 'Full screen', exact: true }).click();
    const full = (await page.getByTestId('design-fullscreen').boundingBox())!;
    expect([Math.round(full.width), Math.round(full.height)]).toEqual([viewport.width, viewport.height]);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('design-fullscreen')).toHaveCount(0);
    // A second version: no code or consent again, one more request.
    await page.getByRole('button', { name: 'Make another version', exact: true }).click();
    await expect(page.getByText('Version 2: My own style', { exact: true })).toBeVisible();
    expect(seen).toHaveLength(2);
    await page.getByRole('button', { name: 'Back to the start screen', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'What would you like to do?', exact: true })).toBeVisible();
  });
}

test('D96: garden: optional type, up to 6 elements and a care level are sent; a photo with a short side under 512 px is refused', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('gharplan.roomAi.testCode', 'owner-code-2026'); localStorage.setItem('gharplan.roomAi.testConsent.v1', '2026-12-07T00:00:00.000Z'); } catch { /* opaque origins have no storage */ } });
  await openRedesign(page);
  const result = await picture(page, 'ai'), seen = await fakeDesign(page, () => ({ status: 200, body: { ok: true, image: result.toString('base64'), width: AIW, height: AIH } }));
  const small = Buffer.from((await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 900; c.height = 500; c.getContext('2d')!.fillRect(0, 0, 900, 500); return c.toDataURL('image/png'); })).split(',')[1]!, 'base64');
  await page.getByTestId('design-file').setInputFiles({ name: 'small.png', mimeType: 'image/png', buffer: small });
  await expect(page.getByRole('alert')).toHaveText('This photo is too small. Its short side must be at least 512 pixels.');
  await page.getByTestId('design-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await picture(page, 'room') });
  await expect(page.getByRole('img', { name: 'Your photo' })).toBeVisible();
  await page.getByText('Garden or outdoor space', { exact: true }).click();
  await page.getByText('Rooftop', { exact: true }).click();
  for (const name of ['Lawn', 'Trees', 'Seating', 'Lighting', 'Path', 'Pergola']) await page.getByText(name, { exact: true }).click();
  await expect(page.getByRole('checkbox', { name: 'Deck' })).toBeDisabled();
  await page.getByText('Low care', { exact: true }).click();
  await page.getByRole('button', { name: 'Make design', exact: true }).click();
  await expect(page.getByTestId('design-result')).toBeVisible();
  const parts = seen[0]!.parts, field = (name: string) => parts.find(p => p.name === name)?.data.toString('utf8');
  expect(parts.map(p => p.name)).toEqual(['room', 'mode', 'space', 'style', 'strictness', 'elements', 'maintenance']);
  expect([field('mode'), field('space'), field('elements'), field('maintenance')]).toEqual(['garden', 'rooftop', 'lawn,trees,seating,lighting,path,pergola', 'low']);
});

test('D97 (phone 360x800): designs are kept on the device: reload shows My designs; open, 2 pictures, delete with Undo', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => { try { localStorage.setItem('gharplan.roomAi.testCode', 'owner-code-2026'); localStorage.setItem('gharplan.roomAi.testConsent.v1', '2026-12-07T00:00:00.000Z'); } catch { /* opaque origins have no storage */ } });
  await openRedesign(page);
  const result = await picture(page, 'ai'), seen = await fakeDesign(page, () => ({ status: 200, body: { ok: true, image: result.toString('base64'), width: AIW, height: AIH } }));
  await page.getByTestId('design-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await picture(page, 'room') });
  await page.getByText('Bedroom', { exact: true }).click();
  await page.getByRole('button', { name: 'Make design', exact: true }).click();
  await expect(page.getByTestId('design-result')).toBeVisible();
  await expect(page.getByTestId('design-project-name')).toHaveText(/^Bedroom · /);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'What would you like to do?', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open AI Redesign', exact: true }).click();
  const list = page.getByTestId('design-list');
  await expect(list.getByTestId('design-card')).toHaveCount(1);
  await expect(list.getByTestId('design-card')).toContainText('Versions: 2');
  // The cover is the newest version's thumbnail, really decoded (240 × 160 for a 3 : 2 photo).
  await expect.poll(() => list.getByTestId('design-card').locator('img').evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([240, 160]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await list.getByRole('button', { name: /^Open Bedroom · / }).click();
  await expect(page.getByTestId('design-result')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Version 1: Modern' })).toBeChecked();
  // The reopened photo is decoded from the device copy and sent at the same AI size.
  await page.getByRole('group', { name: 'How many pictures' }).getByText('2', { exact: true }).click();
  await expect(page.getByText('2 pictures = 2 separate paid AI calls.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Make another version', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Version 3: Modern' })).toBeChecked();
  expect(seen).toHaveLength(3);
  expect(jpegSize(seen[2]!.parts[0]!.data)).toEqual([AIW, AIH]);
  await page.getByRole('button', { name: 'My designs', exact: true }).click();
  await expect(list.getByTestId('design-card')).toContainText('Versions: 4');
  await list.getByRole('button', { name: 'Delete', exact: true }).click();
  await list.getByRole('button', { name: 'Yes, delete', exact: true }).click();
  await expect(page.getByTestId('design-undo')).toBeVisible();
  await expect(list.getByTestId('design-card')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(list.getByTestId('design-card')).toHaveCount(1);
});

/** Width and height from a PNG's IHDR. */
const pngSize = (file: Buffer): [number, number] => [file.readUInt32BE(16), file.readUInt32BE(20)];
test('D98 (phone 360x800): edit a version: box-mark an area, Replace with an armchair; only the marked area changes', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => { try { localStorage.setItem('gharplan.roomAi.testCode', 'owner-code-2026'); localStorage.setItem('gharplan.roomAi.testConsent.v1', '2026-12-07T00:00:00.000Z'); } catch { /* opaque origins have no storage */ } });
  await openRedesign(page);
  // The design answer is red; the edit answer is a solid blue picture of the AI size.
  const red = await picture(page, 'ai'), blue = Buffer.from((await page.evaluate(({ aw, ah }) => { const c = document.createElement('canvas'); c.width = aw; c.height = ah; const g = c.getContext('2d')!; g.fillStyle = 'rgb(30,40,210)'; g.fillRect(0, 0, aw, ah); return c.toDataURL('image/jpeg', .95); }, { aw: AIW, ah: AIH })).split(',')[1]!, 'base64');
  const seen = await fakeDesign(page, () => ({ status: 200, body: { ok: true, image: (seen.length > 1 ? blue : red).toString('base64'), width: AIW, height: AIH } }));
  await page.getByTestId('design-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await picture(page, 'room') });
  await page.getByRole('button', { name: 'Make design', exact: true }).click();
  await expect(page.getByTestId('design-result')).toBeVisible();
  await page.getByRole('button', { name: 'Edit this version', exact: true }).click();
  await page.getByTestId('design-edit').getByText('Box', { exact: true }).click();
  const canvas = page.getByTestId('design-mask'); await canvas.scrollIntoViewIfNeeded(); const box = (await canvas.boundingBox())!;
  expect(Math.abs(box.width / box.height - W / H)).toBeLessThan(.02);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  // Left half of the picture, from 10 % to 90 % of its height: 0.5 × 0.8 = 40 % marked.
  await page.mouse.move(box.x + 1, box.y + box.height * .1); await page.mouse.down();
  await page.mouse.move(box.x + box.width * .3, box.y + box.height * .5, { steps: 4 });
  await page.mouse.move(box.x + box.width * .5, box.y + box.height * .9, { steps: 4 }); await page.mouse.up();
  await expect(page.getByTestId('design-edit-cover')).toHaveText(/^Marked: (39|40|41)(\.\d)? % of the picture$/);
  await page.getByTestId('design-edit').getByText('Armchair', { exact: true }).click();
  await page.getByRole('button', { name: 'Apply edit (1 paid AI call)', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Version 2: Replace' })).toBeChecked();
  expect(seen).toHaveLength(2);
  const parts = seen[1]!.parts, field = (name: string) => parts.find(p => p.name === name)?.data.toString('utf8');
  expect(parts.map(p => p.name)).toEqual(['room', 'mask', 'action', 'item']);
  expect([field('action'), field('item')]).toEqual(['replace', 'armchair']);
  // With a mask OpenAI wants a PNG room and a same-size PNG mask.
  expect([parts[0]!.filename, parts[0]!.type, parts[1]!.filename, parts[1]!.type]).toEqual(['room.png', 'image/png', 'mask.png', 'image/png']);
  expect(pngSize(parts[0]!.data)).toEqual([AIW, AIH]);expect(pngSize(parts[1]!.data)).toEqual([AIW, AIH]);
  // The kept picture: blue inside the mark, still the red design outside it.
  const at = (fx: number, fy: number) => page.getByTestId('design-image').evaluate((img: HTMLImageElement, [x, y]) => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const g = c.getContext('2d')!; g.drawImage(img, 0, 0); return [...g.getImageData(Math.round(x! * c.width), Math.round(y! * c.height), 1, 1).data.slice(0, 3)]; }, [fx, fy]);
  await page.getByRole('button', { name: 'Edit this version', exact: true }).click(); // close the marking canvas, show the result
  const near = (got: number[], want: number[]) => got.reduce((sum, v, i) => sum + Math.abs(v - want[i]!), 0) < 40;
  expect(near(await at(.25, .5), [30, 40, 210])).toBe(true);
  expect(near(await at(.75, .5), [200, 30, 30])).toBe(true);
  expect(near(await at(.25, .03), [200, 30, 30])).toBe(true);
  // Reopening the design keeps the edit as its own version under the design.
  await page.reload();
  await page.getByRole('button', { name: 'Open AI Redesign', exact: true }).click();
  await page.getByTestId('design-list').getByRole('button', { name: /^Open / }).click();
  await expect(page.getByRole('radio', { name: 'Version 2: Replace' })).toBeChecked();
});

test('D99 (phone 360x800): Tap (AI) asks SAM 2 for the tapped surface and adds it to the mark; Recolour then sends that mask', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => { try { localStorage.setItem('gharplan.roomAi.testCode', 'owner-code-2026'); localStorage.setItem('gharplan.roomAi.testConsent.v1', '2026-12-07T00:00:00.000Z'); } catch { /* opaque origins have no storage */ } });
  await openRedesign(page);
  const red = await picture(page, 'ai'), seen = await fakeDesign(page, () => ({ status: 200, body: { ok: true, image: red.toString('base64'), width: AIW, height: AIH } }));
  // The SAM 2 stand-in: a white top half on black (the "wall"), at the photo's size.
  const wall = Buffer.from((await page.evaluate(({ w, h }) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h / 2); return c.toDataURL('image/png'); }, { w: W, h: H })).split(',')[1]!, 'base64');
  const taps: Part[][] = [];
  await page.route('**/api/room-ai/segment', async (route: Route) => {
    const request = route.request(); taps.push(multipart(request.postDataBuffer()!, request.headers()['content-type']!));
    await route.fulfill({ status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ok: true, mask: wall.toString('base64') }) });
  });
  await page.getByTestId('design-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await picture(page, 'room') });
  await page.getByRole('button', { name: 'Make design', exact: true }).click();
  await expect(page.getByTestId('design-result')).toBeVisible();
  await page.getByRole('button', { name: 'Edit this version', exact: true }).click();
  const panel = page.getByTestId('design-edit');
  await panel.getByText('Recolour', { exact: true }).click();
  await panel.getByText('Tap to select (AI)', { exact: true }).click();
  const canvas = page.getByTestId('design-mask'); await canvas.scrollIntoViewIfNeeded(); const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width * .5, box.y + box.height * .25);
  await expect(page.getByTestId('design-tap-note')).toHaveText('Added to the marked area. "Undo step" removes it.');
  await expect(page.getByTestId('design-edit-cover')).toHaveText('Marked: 50 % of the picture');
  expect(taps).toHaveLength(1);
  const field = (name: string) => taps[0]!.find(p => p.name === name)?.data.toString('utf8');
  expect(taps[0]!.map(p => p.name)).toEqual(['room', 'x', 'y']);
  expect(jpegSize(taps[0]!.find(p => p.name === 'room')!.data)).toEqual([W, H]); // the shown version at the photo's size
  expect(Math.abs(Number(field('x')) - W / 2)).toBeLessThanOrEqual(3);expect(Math.abs(Number(field('y')) - H / 4)).toBeLessThanOrEqual(3);
  await page.getByRole('button', { name: 'Apply edit (1 paid AI call)', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Version 2: Recolour' })).toBeChecked();
  const parts = seen[1]!.parts;
  expect(parts.map(p => p.name)).toEqual(['room', 'mask', 'action', 'colour', 'keepLighting']);
});

test('D100 (desktop 1280x800): drop a photo on step 1, turn it, crop it; the design request carries the cropped photo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => { try { localStorage.setItem('gharplan.roomAi.testCode', 'owner-code-2026'); localStorage.setItem('gharplan.roomAi.testConsent.v1', '2026-12-07T00:00:00.000Z'); } catch { /* opaque origins have no storage */ } });
  await openRedesign(page);
  const red = await picture(page, 'ai'), seen = await fakeDesign(page, () => ({ status: 200, body: { ok: true, image: red.toString('base64'), width: AIW, height: AIH } }));
  await expect(page.getByText('On a computer you can also drop a photo here.', { exact: true })).toHaveCount(1); // shown only with a mouse (CSS hover + fine pointer)
  // A real drop: a 1536 × 1024 PNG in a DataTransfer, dispatched on the photo step.
  const step = page.getByTestId('design-photo-step');
  const transfer = await page.evaluateHandle(async () => {
    const c = document.createElement('canvas'); c.width = 1536; c.height = 1024; const g = c.getContext('2d')!; g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, 1536, 1024);
    const blob = await new Promise<Blob>(done => c.toBlob(b => done(b!), 'image/png'));
    const data = new DataTransfer(); data.items.add(new File([blob], 'room.png', { type: 'image/png' })); return data;
  });
  await step.dispatchEvent('dragover', { dataTransfer: transfer });
  await step.dispatchEvent('drop', { dataTransfer: transfer });
  await expect(page.getByRole('img', { name: 'Your photo' })).toBeVisible();
  await page.getByRole('button', { name: 'Turn right', exact: true }).click();
  await expect.poll(() => page.getByRole('img', { name: 'Your photo' }).evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1024, 1536]);
  await page.getByRole('button', { name: 'Turn left', exact: true }).click();
  await page.getByRole('button', { name: 'Crop', exact: true }).click();
  const area = page.getByTestId('design-crop-area'); const box = (await area.boundingBox())!;
  // The middle 60 % × 60 %: 922 × 614 px of 1536 × 1024 (rounded to whole pixels).
  await page.mouse.move(box.x + box.width * .2, box.y + box.height * .2); await page.mouse.down();
  await page.mouse.move(box.x + box.width * .8, box.y + box.height * .8, { steps: 5 }); await page.mouse.up();
  await expect(page.getByTestId('design-crop-note')).toHaveText(/^Keeps 92[0-3] × 61[2-6] pixels\.$/);
  await page.getByRole('button', { name: 'Use this part', exact: true }).click();
  await expect.poll(() => page.getByRole('img', { name: 'Your photo' }).evaluate((img: HTMLImageElement) => Math.abs(img.naturalWidth / img.naturalHeight - 1.5) < .01)).toBe(true);
  await page.getByRole('button', { name: 'Make design', exact: true }).click();
  await expect(page.getByTestId('design-result')).toBeVisible();
  // aiSize(922, 614) = 992 × 672 (scaled up to the OpenAI minimum, like 768 × 512).
  expect(jpegSize(seen[0]!.parts[0]!.data)).toEqual([AIW, AIH]);
  await expect(page.getByRole('button', { name: 'Crop', exact: true })).toHaveCount(0);
});

test('D95: a server that is not set up shows the same honest message as AI preview, and nothing is retried', async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem('gharplan.roomAi.testCode', 'owner-code-2026'); localStorage.setItem('gharplan.roomAi.testConsent.v1', '2026-12-07T00:00:00.000Z'); } catch { /* opaque origins have no storage */ } });
  await openRedesign(page);
  const seen = await fakeDesign(page, () => ({ status: 503, body: { ok: false, code: 'NOT_SET_UP' } }));
  await page.getByTestId('design-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await picture(page, 'room') });
  await page.getByRole('button', { name: 'Make design', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('AI is not set up on the server yet.');
  expect(seen).toHaveLength(1);
  await expect(page.getByTestId('design-result')).toHaveCount(0);
});

test('D95: Hindi labels on the AI Redesign page', async ({ page }) => {
  await openRedesign(page);
  await page.getByRole('button', { name: 'हिन्दी', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'AI रीडिज़ाइन', level: 1 })).toBeVisible();
  await expect(page.getByText('पूजा घर', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'डिज़ाइन बनाएँ', exact: true })).toBeVisible();
});

test('Batch 4 (phone 360x800): 👍/👎 on a design is kept on the device after reload; tapping again removes it; nothing extra is sent', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => { try { localStorage.setItem('gharplan.roomAi.testCode', 'owner-code-2026'); localStorage.setItem('gharplan.roomAi.testConsent.v1', '2026-12-07T00:00:00.000Z'); } catch { /* opaque origins have no storage */ } });
  await openRedesign(page);
  const result = await picture(page, 'ai'), seen = await fakeDesign(page, () => ({ status: 200, body: { ok: true, image: result.toString('base64'), width: AIW, height: AIH } }));
  const requests: string[] = []; page.on('request', r => { if (r.url().includes('/api/')) requests.push(new URL(r.url()).pathname); });
  await page.getByTestId('design-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await picture(page, 'room') });
  await page.getByText('Bedroom', { exact: true }).click();
  await page.getByRole('button', { name: 'Make design', exact: true }).click();
  const feedback = page.getByTestId('design-feedback');
  await expect(feedback).toBeVisible();
  await expect(feedback).toContainText('Your answer is kept only on this phone. Nothing is sent.');
  await feedback.getByRole('button', { name: 'Not good', exact: true }).click();
  await expect(feedback.getByRole('button', { name: 'Not good', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await feedback.getByText('Wrong style', { exact: true }).click();
  await feedback.getByText('The room layout changed', { exact: true }).click();
  await expect(feedback.getByRole('checkbox', { name: 'Wrong style' })).toBeChecked();
  for (const name of ['Good', 'Not good']) expect((await feedback.getByRole('button', { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'Open AI Redesign', exact: true }).click();
  await page.getByTestId('design-list').getByRole('button', { name: /^Open Bedroom · / }).click();
  await expect(feedback.getByRole('button', { name: 'Not good', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(feedback.getByRole('checkbox', { name: 'Wrong style' })).toBeChecked();
  await expect(feedback.getByRole('checkbox', { name: 'The room layout changed' })).toBeChecked();
  await expect(feedback.getByRole('checkbox', { name: 'Looks unreal' })).not.toBeChecked();
  await feedback.getByRole('button', { name: 'Good', exact: true }).click();
  await expect(feedback.getByRole('button', { name: 'Good', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(feedback.getByRole('checkbox')).toHaveCount(0);
  await feedback.getByRole('button', { name: 'Good', exact: true }).click();
  await expect(feedback.getByRole('button', { name: 'Good', exact: true })).toHaveAttribute('aria-pressed', 'false');
  expect(seen).toHaveLength(1);
  expect(requests.filter(p => p !== '/api/room-ai/status')).toEqual(['/api/room-ai/design']);
});

test('Batch 4 (phone 360x800): first-run intro: 3 skippable cards; Skip is remembered after reload; the last card opens the photo picker', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openRedesign(page);
  const intro = page.getByTestId('design-intro');
  await expect(intro).toBeVisible();
  await expect(intro.getByRole('heading', { name: 'Start with one photo' })).toBeVisible();
  for (const name of ['Next', 'Skip']) expect((await intro.getByRole('button', { name, exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await intro.getByRole('button', { name: 'Next', exact: true }).click();
  await intro.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(intro.getByTestId('design-intro-count')).toHaveText('3 of 3');
  const chooser = page.waitForEvent('filechooser');
  await intro.getByRole('button', { name: 'Choose a photo', exact: true }).click();
  await (await chooser).setFiles({ name: 'room.png', mimeType: 'image/png', buffer: await picture(page, 'room') });
  await expect(page.getByRole('img', { name: 'Your photo' }).first()).toBeVisible();
  await expect(intro).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Open AI Redesign', exact: true }).click();
  await expect(page.getByTestId('design-photo-step')).toBeVisible();
  await expect(intro).toHaveCount(0);
});

test('Batch 4: Skip on the first intro card is remembered', async ({ page }) => {
  await openRedesign(page);
  await page.getByTestId('design-intro').getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.getByTestId('design-intro')).toHaveCount(0);
  await page.reload(); await page.getByRole('button', { name: 'Open AI Redesign', exact: true }).click();
  await expect(page.getByTestId('design-photo-step')).toBeVisible();
  await expect(page.getByTestId('design-intro')).toHaveCount(0);
});

test('Batch 4 (phone 360x800): questions and answers at the end of AI Redesign open one by one; Hindi too', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openRedesign(page);
  const faq = page.getByTestId('design-faq');
  await expect(faq.getByRole('heading', { name: 'Questions and answers' })).toBeVisible();
  await expect(faq.locator('details')).toHaveCount(8);
  const question = faq.getByText('What is sent, and to whom?', { exact: true });
  expect((await question.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await expect(faq.getByText(/Nothing, until you tap Make design/)).toBeHidden();
  await question.click();
  await expect(faq.getByText(/Nothing, until you tap Make design/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.getByRole('button', { name: 'हिन्दी', exact: true }).click();
  await expect(faq.getByRole('heading', { name: 'सवाल और जवाब' })).toBeVisible();
});
