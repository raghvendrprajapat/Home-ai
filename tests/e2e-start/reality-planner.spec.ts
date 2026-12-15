import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

// D109 "Make this design a reality". This build has AI test mode on, but every /api/room-ai/plan call is answered by
// page.route here: no request ever reaches OpenAI. Test 1 uses no AI at all: the change list comes from the Visualizer
// changes, the customer adds one, measures in feet, sees areas and checks, picks a budget level, ticks progress and finds
// the plan again after reopening the room from the device. Test 2 uses faked AI answers for changes and the guide and
// checks that the app's own safety pass is applied to them.
// Claude-authored builder test, not an independent fixture. Areas are worked out by hand:
//   wall 12 ft × room height 9 ft = 3658 mm × 2743 mm = 10 033 894 mm², minus one 914 × 2134 mm door (1 950 476 mm²)
//   = 8 083 418 mm² = 87.0 sq ft (8.1 m²);  floor 12 ft × 10 ft = 3658 × 3048 = 11 149 584 mm² = 120.0 sq ft (11.1 m²).
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('gharplan-e2e-sample', 'fixture'); } catch { /* opaque origins have no storage */ } }); });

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
/** Answers /api/room-ai/plan from `answer` and records every request (code header and form parts). */
async function fakePlan(page: Page, answer: (step: string, parts: Part[]) => unknown) {
  const seen: { code: string; parts: Part[] }[] = [];
  await page.route('**/api/room-ai/plan', async route => {
    const request = route.request(), parts = multipart(request.postDataBuffer()!, request.headers()['content-type']!);
    seen.push({ code: request.headers()['x-room-ai-code'] ?? '', parts });
    const step = parts.find(p => p.name === 'step')!.data.toString('utf8');
    await route.fulfill({ status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify(answer(step, parts)) });
  });
  return seen;
}
async function solid(page: Page, w: number, h: number, colour: string, type: 'image/png' | 'image/jpeg'): Promise<Buffer> {
  const url = await page.evaluate(({ w, h, colour, type }) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = colour; g.fillRect(0, 0, w, h); return c.toDataURL(type, 0.95); }, { w, h, colour, type });
  return Buffer.from(url.split(',')[1]!, 'base64');
}
async function band(page: Page, view: ReturnType<Page['getByRole']>, at: number) {
  const box = (await view.getByTestId('viz-mask').boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * at); await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * at, { steps: 12 }); await page.mouse.up();
}

/** A room photo with two Visualizer changes (paint on a wall, a tile on the floor), on the Result step. */
async function twoChanges(page: Page) {
  await page.goto('/'); await page.getByRole('button', { name: 'Open Room Visualizer', exact: true }).click();
  await page.locator('input.viz-file').setInputFiles({ name: 'room.png', mimeType: 'image/png', buffer: await solid(page, 600, 400, 'rgb(128,128,128)', 'image/png') });
  const view = page.getByRole('dialog', { name: 'Room photo', exact: true });
  await expect(view.getByTestId('viz-mask')).toBeVisible();
  // Two Visualizer changes: paint on a wall, then a tile on the floor.
  await band(page, view, 0.25);
  await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
  await view.getByLabel('This area is', { exact: true }).selectOption('wall');
  await view.getByLabel('Custom colour', { exact: true }).fill('#ff0000');
  await view.getByRole('button', { name: 'Show result', exact: true }).click();
  await view.getByRole('button', { name: 'Add another change on top', exact: true }).click();
  await band(page, view, 0.8);
  await view.getByRole('button', { name: 'Next: choose the material', exact: true }).click();
  await view.getByLabel('This area is', { exact: true }).selectOption('floor');
  await view.getByRole('button', { name: 'Tiles / sunmica', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await view.getByRole('button', { name: 'Upload a tile, laminate or wallpaper photo', exact: true }).click();
  await (await chooser).setFiles({ name: 'tile.jpg', mimeType: 'image/jpeg', buffer: await solid(page, 800, 800, 'rgb(40,60,200)', 'image/jpeg') });
  await expect(view.getByTestId('viz-pattern-thumb')).toBeVisible();
  await view.getByRole('button', { name: 'Show result', exact: true }).click();
  return view;
}

test('D109: plan without AI — changes, sizes and areas, checks, budget, progress kept on the device', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const seen = await fakePlan(page, () => ({ ok: false, code: 'UNEXPECTED' }));
  const view = await twoChanges(page);

  // 1. Your design. The design on screen is kept first, so the plan has a design to come back to.
  await view.getByTestId('dr-open').click();
  const plan = view.getByTestId('dr-panel');
  await expect(plan.getByRole('heading', { name: 'Your design', exact: true })).toBeVisible();
  await expect(plan.getByText('Step 1 of 7', { exact: true })).toBeVisible();
  await expect(plan.getByRole('button', { name: 'Find changes with AI', exact: true })).toBeVisible();

  // 2. What needs to change: the two Visualizer changes, then one added by hand (wired lights).
  await plan.getByRole('button', { name: 'Next', exact: true }).click();
  const changes = plan.getByTestId('dr-change');
  await expect(changes).toHaveCount(2);
  await expect(changes.nth(0)).toContainText('Paint · A wall');
  await expect(changes.nth(1)).toContainText('Floor tiles · The floor');
  await expect(changes.nth(1)).toContainText('Skilled worker recommended');
  await plan.getByLabel('Type of work', { exact: true }).last().selectOption('electrical');
  await plan.getByRole('button', { name: 'Add a change', exact: true }).click();
  await expect(changes).toHaveCount(3);
  await expect(changes.nth(2)).toContainText('Professional required');

  // 3. Sizes and checks, in feet and inches.
  await plan.getByRole('button', { name: 'Next', exact: true }).click();
  const room = plan.getByRole('group', { name: 'Room size' });
  await room.getByLabel('Length ft', { exact: true }).fill('12');
  await room.getByLabel('Width ft', { exact: true }).fill('10');
  await room.getByLabel('Height ft', { exact: true }).fill('9');
  const wall = plan.getByTestId('dr-measure-change').filter({ hasText: 'Paint · A wall' });
  await wall.getByLabel('Wall width ft', { exact: true }).fill('12');
  await wall.getByRole('button', { name: 'Add a door or window', exact: true }).click();
  await expect(wall).toContainText('Area: 87 sq ft (8.1 m²)');
  await expect(plan.getByTestId('dr-measure-change').filter({ hasText: 'Floor tiles' })).toContainText('Area: 120 sq ft (11.1 m²)');
  await expect(plan.getByTestId('dr-checks')).toContainText('only a licensed electrician should do any wiring');
  await expect(plan.getByTestId('dr-checks')).toContainText('a new floor raises the level');
  await room.getByLabel('Length ft', { exact: true }).fill('120');
  await expect(room.getByRole('alert')).toContainText('Check this size');
  await room.getByLabel('Length ft', { exact: true }).fill('12');

  // 4. Budget options: relative cost words, never prices.
  await plan.getByRole('button', { name: 'Next', exact: true }).click();
  await plan.getByRole('radio', { name: /Budget-friendly/ }).check();
  const options = plan.getByTestId('dr-option');
  await expect(options).toHaveCount(3);
  await expect(options.filter({ hasText: 'Paint · A wall' })).toContainText('Do now');
  await expect(options.filter({ hasText: 'Paint · A wall' }).getByLabel('Material', { exact: true })).toHaveValue('distemper');
  await expect(plan).not.toContainText('₹');

  // 5. Guide: only made when the customer asks (AI).  6. Materials: area only, quantity not verified.
  await plan.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(plan.getByRole('button', { name: 'Make my guide with AI', exact: true })).toBeVisible();
  await expect(plan.getByTestId('dr-task')).toHaveCount(0);
  await plan.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(plan).toContainText('Quantity not yet verified.');
  await expect(plan.getByTestId('dr-material-area').filter({ hasText: 'Floor tiles' })).toContainText('Area: 120 sq ft');

  // 7. Progress: 3 milestones + 3 changes + the final check = 7 items.
  await plan.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(plan.getByTestId('dr-progress')).toHaveText('0 of 7 done (0%)');
  await plan.getByRole('checkbox', { name: 'Measure the room and each area', exact: true }).check();
  await plan.getByRole('checkbox', { name: 'Paint · A wall done', exact: true }).check();
  await expect(plan.getByTestId('dr-progress')).toHaveText('2 of 7 done (29%)');
  await expect(plan.getByTestId('dr-save-note')).toHaveText('Plan saved on this phone.');

  // Reopen the room from the device: the plan comes back with its sizes and ticks.
  await plan.getByRole('button', { name: 'Back to the visualizer', exact: true }).click();
  await view.getByRole('button', { name: 'Close room photo', exact: true }).click();
  const recent = page.getByRole('region', { name: 'Recent room photos' }); await expect(recent).toBeVisible();
  await recent.locator('.room-recent-open').first().click();
  await view.getByTestId('dr-open').click();
  await expect(plan.getByTestId('dr-change')).toHaveCount(0);
  await plan.getByRole('button', { name: 'Progress', exact: true }).click();
  await expect(plan.getByTestId('dr-progress')).toHaveText('2 of 7 done (29%)');
  await plan.getByRole('button', { name: 'Sizes and checks', exact: true }).click();
  await expect(plan.getByRole('group', { name: 'Room size' }).getByLabel('Length ft', { exact: true })).toHaveValue('12');
  expect(seen, 'no AI request without an AI button').toHaveLength(0);
});

test('D109: AI finds a change, the customer confirms it, the AI guide is checked by the app (help floor, electrician card)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const seen = await fakePlan(page, (step, parts) => step === 'analyse'
    ? { ok: true, step, changes: [{ kind: 'ceiling', target: 'ceiling', existing: 'plain white', desired: 'cove ceiling', confidence: 'medium' }], notes: [{ kind: 'door', text: 'The door may touch the new floor' }] }
    : { ok: true, step, tasks: [
      { id: 't1', changeIds: [], general: 'protect', phase: 'A', title: 'Cover the floor and furniture', why: 'Dust', where: 'Whole room', materials: [{ name: 'Plastic sheet', purpose: 'Cover' }], tools: ['Tape'], prep: [], steps: ['Cover everything'], help: 'diy', helpWhy: '', dependsOn: [], output: 'Room covered', checklist: ['Nothing open'], cautions: [], electrician: false, wiringRemoved: false },
      { id: 't2', changeIds: ['v2'], general: null, phase: 'C', title: 'Lay the floor tiles', why: 'New floor', where: 'Floor', materials: [{ name: 'Tile adhesive', purpose: 'Fix tiles' }], tools: ['Notched trowel'], prep: ['Level the floor'], steps: ['Spread adhesive', 'Place tiles'], help: 'diy', helpWhy: 'Easy', dependsOn: ['t1'], output: 'Tiles set', checklist: ['Tiles level'], cautions: ['Sharp edges'], electrician: false, wiringRemoved: false },
      // The AI wrongly writes wiring steps for the wired-lights change: the app shows only the electrician card.
      { id: 't4', changeIds: [(JSON.parse(parts.find(p => p.name === 'plan')!.data.toString()) as { changes: { id: string; kind: string }[] }).changes.find(c => c.kind === 'electrical')!.id], general: null, phase: 'B', title: 'Run new wires', why: '', where: '', materials: [{ name: 'Copper wire', purpose: '' }], tools: ['Tester'], prep: [], steps: ['Open the board and connect the wires'], help: 'diy', helpWhy: '', dependsOn: [], output: '', checklist: [], cautions: [], electrician: false, wiringRemoved: false },
      { id: 't3', changeIds: ['ghost'], general: null, phase: 'C', title: 'Ghost task', why: '', where: '', materials: [], tools: [], prep: [], steps: ['Should not show'], help: 'diy', helpWhy: '', dependsOn: [], output: '', checklist: [], cautions: [], electrician: false, wiringRemoved: false },
    ] });
  const view = await twoChanges(page);
  await view.getByTestId('dr-open').click();
  const plan = view.getByTestId('dr-panel');
  await plan.getByRole('button', { name: 'Find changes with AI', exact: true }).click();
  await page.getByRole('textbox', { name: 'Private AI code' }).fill('owner-code-2026');
  await page.getByRole('button', { name: 'Use this code', exact: true }).click();
  await expect(page.getByTestId('ai-consent')).toContainText('your room photo and the chosen design are sent to OpenAI');
  await page.getByRole('button', { name: 'I agree, continue', exact: true }).click();
  await expect(plan.getByTestId('dr-ai-note')).toHaveText('AI suggested 1 changes. Check them in the next step.');
  expect(seen).toHaveLength(1);
  const analyse = seen[0]!, field = (name: string) => analyse.parts.find(p => p.name === name);
  expect(analyse.code).toBe('owner-code-2026');
  expect([field('step')!.data.toString(), field('lang')!.data.toString()]).toEqual(['analyse', 'en']);
  expect([field('before')!.type, field('after')!.type]).toEqual(['image/jpeg', 'image/jpeg']);
  expect(JSON.parse(field('known')!.data.toString())).toEqual([{ kind: 'paint', target: 'wall' }, { kind: 'floor-tiles', target: 'floor' }]);

  // The AI change waits for the customer; once confirmed it counts.
  await plan.getByRole('button', { name: 'Next', exact: true }).click();
  const proposed = plan.getByTestId('dr-change').nth(2);
  await expect(proposed).toContainText('Ceiling design · The ceiling');
  await expect(proposed).toContainText('AI guess');
  await expect(proposed).toContainText('Waiting for your check');
  await proposed.getByRole('button', { name: 'Yes, change this', exact: true }).click();
  await expect(proposed).toContainText('Will change');
  await plan.getByLabel('Type of work', { exact: true }).last().selectOption('electrical');
  await plan.getByRole('button', { name: 'Add a change', exact: true }).click();
  await plan.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(plan.getByTestId('dr-checks')).toContainText('AI noticed: The door may touch the new floor');
  await expect(plan.getByTestId('dr-checks')).toContainText('ceiling work needs a trained professional');

  // The guide: sent without photos; a task for an unknown change is dropped; "diy" floor tiles are raised.
  await plan.getByRole('button', { name: 'Step-by-step guide', exact: true }).click();
  await plan.getByRole('button', { name: 'Make my guide with AI', exact: true }).click();
  await expect(plan.getByTestId('dr-task')).toHaveCount(3);
  expect(seen).toHaveLength(2);
  const guide = seen[1]!, sent = JSON.parse(guide.parts.find(p => p.name === 'plan')!.data.toString());
  expect(guide.parts.some(p => p.filename)).toBe(false);
  expect(sent.changes.map((c: { kind: string }) => c.kind)).toEqual(['paint', 'floor-tiles', 'ceiling', 'electrical']);
  const electrician = plan.getByTestId('dr-task').filter({ hasText: 'Call a licensed electrician' });
  await expect(electrician).toContainText('Do not open boards or touch wires yourself.');
  await expect(plan).not.toContainText('Open the board and connect the wires');
  await expect(plan).not.toContainText('Copper wire');
  await expect(plan).toContainText('This guide is general help written by AI.');
  await expect(plan).not.toContainText('Ghost task');
  const tiles = plan.getByTestId('dr-task').filter({ hasText: 'Lay the floor tiles' });
  await tiles.locator('summary').click();
  await expect(tiles).toContainText('Skilled worker recommended');
  await expect(tiles).toContainText('Do after: Cover the floor and furniture');
  await plan.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(plan).toContainText('Tile adhesive');
  await plan.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(plan.getByTestId('dr-progress')).toHaveText('0 of 3 done (0%)');
});

test('D109 scenario 9: a broken or weak inspiration photo is handled honestly (no invented colours)', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.addInitScript(() => { try { localStorage.setItem('gharplan.roomAi.testCode', 'owner-code-2026'); localStorage.setItem('gharplan.roomAi.testConsent.v1', '2026-12-15T00:00:00.000Z'); } catch { /* opaque origins have no storage */ } });
  let answer: unknown = { ok: true, step: 'inspiration', colours: [], materials: [], style: '' };
  const seen = await fakePlan(page, () => answer);
  const view = await twoChanges(page);
  await view.getByTestId('dr-open').click();
  const plan = view.getByTestId('dr-panel');
  // A file that is not a picture is refused with the photo tool's own reason; nothing is sent.
  await plan.getByLabel('Add a photo you like').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo') });
  await expect(plan.getByTestId('dr-ai-note')).toHaveText('This file is not a picture. Choose a JPG or PNG photo.');
  // A tiny, flat photo is accepted; the AI reads nothing clear from it and the app says so.
  await plan.getByLabel('Add a photo you like').setInputFiles({ name: 'blur.jpg', mimeType: 'image/jpeg', buffer: await solid(page, 48, 36, 'rgb(120,120,118)', 'image/jpeg') });
  await expect(plan.getByRole('img', { name: 'Inspiration photo (optional)' })).toBeVisible();
  await plan.getByRole('button', { name: 'Read colours with AI', exact: true }).click();
  await expect(plan.getByTestId('dr-inspiration-nothing')).toHaveText('AI could not read clear colours or materials from this photo. Try a brighter, sharper photo.');
  expect(seen).toHaveLength(1);
  expect(seen[0]!.parts.map(p => p.name).sort()).toEqual(['lang', 'photo', 'step']);
  // A clear reading shows exactly what was returned (bad colour codes are dropped by the app).
  answer = { ok: true, step: 'inspiration', colours: ['#d8c3a5', 'beige', '#8e8d8a'], materials: ['Oak-look laminate'], style: 'Warm minimal' };
  await plan.getByRole('button', { name: 'Read colours with AI', exact: true }).click();
  await expect(plan.getByTestId('dr-inspiration-reading')).toContainText('Materials: Oak-look laminate');
  await expect(plan.getByTestId('dr-inspiration-reading').locator('.dr-swatch')).toHaveCount(2);
  await expect(plan.getByTestId('dr-inspiration-nothing')).toHaveCount(0);
});
