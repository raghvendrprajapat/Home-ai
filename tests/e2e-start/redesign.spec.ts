import { test, expect } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

// D95 AI Redesign (third start-screen section) in AI test mode, against an in-test stand-in for /api/room-ai/design
// (page.route). No request ever reaches OpenAI: the "AI result" is a solid red JPEG made in the page.
// Claude-authored builder test, not an independent fixture.
const CODE = 'owner-code-2026', W = 600, H = 400;
// aiSize(600, 400) = 992 × 672 (the same numbers as tests/e2e-ai-test/room-ai-test.spec.ts).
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
    await page.getByText('Sage green', { exact: true }).click();
    await page.getByText('Creative', { exact: true }).click();
    await page.getByRole('textbox', { name: /Anything else/ }).fill('wooden gate');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const name of ['Villa', 'Tropical']) expect((await page.getByText(name, { exact: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.getByRole('button', { name: 'Make design', exact: true }).click();
    await page.getByRole('textbox', { name: 'Private AI code' }).fill(CODE);
    await page.getByRole('button', { name: 'Use this code', exact: true }).click();
    await expect(page.getByTestId('ai-consent')).toContainText('sends your photo, the choices you picked and any extra words you typed to OpenAI');
    expect(seen).toHaveLength(0);
    await page.getByRole('button', { name: 'I agree, continue', exact: true }).click();
    await expect(page.getByTestId('design-result')).toBeVisible();
    expect(seen).toHaveLength(1);
    const { code, parts } = seen[0]!, field = (name: string) => parts.find(p => p.name === name)?.data.toString('utf8');
    expect(code).toBe(CODE);
    expect(parts.map(p => p.name)).toEqual(['room', 'mode', 'space', 'style', 'strictness', 'mood', 'palette', 'note']);
    expect([field('mode'), field('space'), field('style'), field('strictness'), field('mood'), field('palette'), field('note')]).toEqual(['exterior', 'villa', 'tropical', 'creative', 'airy', 'sage', 'wooden gate']);
    const room = parts[0]!;
    expect([room.filename, room.type]).toEqual(['room.jpg', 'image/jpeg']);
    expect(jpegSize(room.data)).toEqual([AIW, AIH]);
    // The answer is shown over the photo's own frame (600 × 400 shape) and its pixels really are the red AI picture.
    const frame = (await page.getByTestId('design-compare').boundingBox())!;
    expect(Math.abs(frame.width / frame.height - W / H)).toBeLessThan(.02);
    const red = await page.getByTestId('design-image').evaluate((img: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = 4; c.height = 4; const g = c.getContext('2d')!; g.drawImage(img, 0, 0, 4, 4); return [...g.getImageData(1, 1, 1, 1).data.slice(0, 3)]; });
    expect(Math.abs(red[0]! - 200) + Math.abs(red[1]! - 30) + Math.abs(red[2]! - 30)).toBeLessThan(30);
    expect(page.getByRole('slider', { name: 'Before and after divider' })).toBeTruthy();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // A second version: no code or consent again, one more request.
    await page.getByRole('button', { name: 'Make another version', exact: true }).click();
    await expect(page.getByText('Version 2: Tropical', { exact: true })).toBeVisible();
    expect(seen).toHaveLength(2);
    await page.getByRole('button', { name: 'Back to the start screen', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'What would you like to do?', exact: true })).toBeVisible();
  });
}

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
