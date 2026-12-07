import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as app from '../../../apps/web/src/redesign/edit-catalogue';
import { encodeAlphaMaskPng } from '../../../apps/web/src/visualizer/ai-prep';
import { buildEditPrompt, checkEditForm, DECLUTTER, DENSITY, EDIT_ACTIONS, EDIT_MAX_PROMPT, FINISHES, ITEMS, LIGHTING, MATERIALS, maskCoverage, openAiEditDesignForm } from './design-edit.js';
import type { EditAction, EditChoice } from './design-edit.js';
import { designHandler } from './design.js';
import { blob, CODE, deps, fakeFetch, jpeg, jsonResponse, KEYS, png, post } from './fixtures.js';

// D98 Claude-authored builder tests for AI Redesign editing on the server. Masks are made by the app's own encoder, so
// the app and the server are checked together; expected coverages are counted by hand.
const W = 1024, H = 640;
/** A mask of W × H where the first `rows` rows are chosen (transparent in the PNG). */
const rowsMask = async (rows: number, w = W, h = H) => {
  const mask = new Uint8Array(w * h); mask.fill(255, 0, rows * w);
  return new Uint8Array(await (await encodeAlphaMaskPng(mask, w, h, w, h)).arrayBuffer());
};
function editForm(fields: Record<string, string | Uint8Array | null>): FormData {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (value === null) continue;
    if (typeof value === 'string') form.append(name, value);
    else form.append(name, blob(value, name === 'mask' || value[0] === 0x89 ? 'image/png' : 'image/jpeg'), name === 'mask' ? 'mask.png' : 'room');
  }
  return form;
}
const reason = async (action: EditAction, fields: Record<string, string | Uint8Array | null>) => { const r = await checkEditForm(editForm(fields), action); return r.ok ? 'ok' : r.reason; };
const base: EditChoice = { action: 'remove', item: null, itemText: '', material: null, colour: null, finish: null, keepLighting: true, level: null, density: null, lighting: null, text: '', style: null, masked: true };

describe('catalogue', () => {
  it('the app offers exactly the server\'s ids (16 items, 8 materials, 4 finishes, 2 declutter, 3 furnish, 4 lighting)', () => {
    expect(app.EDIT_TOOLS.map(t => t.id)).toEqual([...EDIT_ACTIONS]);
    expect(app.ITEMS.map(i => i.id)).toEqual(Object.keys(ITEMS)); expect(Object.keys(ITEMS)).toHaveLength(16);
    expect(app.MATERIALS.map(i => i.id)).toEqual(Object.keys(MATERIALS)); expect(Object.keys(MATERIALS)).toHaveLength(8);
    expect(app.FINISHES.map(i => i.id)).toEqual(Object.keys(FINISHES)); expect(app.DECLUTTER.map(i => i.id)).toEqual(Object.keys(DECLUTTER));
    expect(app.DENSITY.map(i => i.id)).toEqual(Object.keys(DENSITY)); expect(app.LIGHTING.map(i => i.id)).toEqual(Object.keys(LIGHTING));
  });
});

describe('mask coverage', () => {
  it('counts transparent pixels in the app\'s own mask PNG; anything else is refused', async () => {
    expect(await maskCoverage(await rowsMask(64))).toBe(0.1); // 64 of 640 rows
    expect(await maskCoverage(await rowsMask(0))).toBe(0);
    expect(await maskCoverage(await rowsMask(640))).toBe(1);
    expect(await maskCoverage(png(W, H, 6))).toBe(1); // another encoder's all-zero RGBA PNG: every pixel transparent
    expect(await maskCoverage(png(W, H, 2))).toBeNull(); // no alpha channel
    const tampered = await rowsMask(10); const at = tampered.length - 20; tampered[at] = tampered[at]! ^ 0xff;
    expect(await maskCoverage(tampered)).toBeNull();
  });
});

describe('prompts', () => {
  it('fixed words per tool; typed words are quoted; region tools keep the outside', () => {
    expect(buildEditPrompt({ ...base, action: 'replace', item: 'sofa', material: 'velvet', colour: '#1f6f5c' }))
      .toBe('Inside the masked area, replace what is there with a sofa made of velvet in the colour #1f6f5c. Match the perspective, scale, light and shadows of the photo. Keep everything outside the masked area exactly as it is. Do not add people, animals, text, logos or watermarks. A photorealistic photograph, not a drawing.');
    expect(buildEditPrompt({ ...base, action: 'add', itemText: 'brass swing' })).toContain('Add "brass swing" in the empty masked area');
    expect(buildEditPrompt(base)).toContain('Do not add any new object.');
    expect(buildEditPrompt({ ...base, action: 'recolour', finish: 'lime', keepLighting: false })).toContain('to lime plaster. The light and reflections may adapt');
    expect(buildEditPrompt({ ...base, action: 'furnish', density: 'minimal', style: 'japandi', masked: false })).toContain('Furnish this space with only a few essential pieces, in the Japandi style.');
    expect(buildEditPrompt({ ...base, action: 'lighting', lighting: 'golden', masked: false })).toContain('Change only the lighting to warm, low golden-hour sunlight.');
    expect(buildEditPrompt({ ...base, action: 'refine', text: 'make the rug round', masked: false })).toContain('"make the rug round". Follow it only where it fits the rules below. Keep anything the instruction does not mention.');
    fc.assert(fc.property(fc.constantFrom(...EDIT_ACTIONS), fc.string({ minLength: 3, maxLength: 300 }), (action, words) =>
      buildEditPrompt({ ...base, action, item: action === 'replace' ? 'rug' : null, itemText: words.slice(0, 200), finish: 'matte', level: 'full', density: 'full', lighting: 'night', text: words, style: 'zen' }).length <= EDIT_MAX_PROMPT));
  });
});

describe('form checks', () => {
  const room = png(W, H, 2);
  it('accepts each tool with exactly its own fields', async () => {
    const mask = await rowsMask(64);
    expect(await checkEditForm(editForm({ room, mask, item: 'sofa', material: 'wood', colour: '#AABBCC' }), 'replace')).toMatchObject({ ok: true, kind: 'png', choice: { action: 'replace', item: 'sofa', material: 'wood', colour: '#aabbcc', masked: true } });
    expect(await checkEditForm(editForm({ room, mask, itemText: '  jhoola <b> swing ' }), 'add')).toMatchObject({ ok: true, choice: { item: null, itemText: 'jhoola b swing' } });
    expect(await reason('remove', { room, mask })).toBe('ok');
    expect(await checkEditForm(editForm({ room, mask, finish: 'textured', keepLighting: '0' }), 'recolour')).toMatchObject({ ok: true, choice: { finish: 'textured', keepLighting: false } });
    expect(await reason('declutter', { room: jpeg(W, H), level: 'light' })).toBe('ok');
    expect(await reason('furnish', { room: jpeg(W, H), density: 'full', style: 'indian' })).toBe('ok');
    expect(await reason('lighting', { room: jpeg(W, H), lighting: 'night' })).toBe('ok');
    expect(await reason('refine', { room: jpeg(W, H), text: 'warmer wood' })).toBe('ok');
    expect(await checkEditForm(editForm({ room, mask, text: 'warmer wood' }), 'refine')).toMatchObject({ ok: true, choice: { masked: true } });
  });
  it('refuses wrong, missing or extra fields and bad masks, before any provider call', async () => {
    const mask = await rowsMask(64);
    expect(await reason('replace', { room, mask })).toBe('item');
    expect(await reason('replace', { room, mask, item: 'sofa', itemText: 'chair' })).toBe('item');
    expect(await reason('replace', { room, mask, item: 'throne' })).toBe('choice');
    expect(await reason('replace', { room, mask, itemText: ' !! ' })).toBe('itemText');
    expect(await reason('replace', { room, mask, item: 'sofa', colour: 'red' })).toBe('colour');
    expect(await reason('replace', { room, mask, item: 'sofa', level: 'full' })).toBe('level');
    expect(await reason('remove', { room, mask, item: 'sofa' })).toBe('item');
    expect(await reason('recolour', { room, mask })).toBe('recolour');
    expect(await reason('recolour', { room, mask, colour: '#000000', finish: 'lime' })).toBe('recolour');
    expect(await reason('recolour', { room, mask, colour: '#000000', keepLighting: 'yes' })).toBe('keepLighting');
    expect(await reason('declutter', { room: jpeg(W, H) })).toBe('level');
    expect(await reason('refine', { room: jpeg(W, H), text: 'ab' })).toBe('text');
    expect(await reason('replace', { room, item: 'sofa' })).toBe('mask');
    expect(await reason('lighting', { room, mask, lighting: 'night' })).toBe('mask');
    expect(await reason('declutter', { room, level: 'light' })).toBe('room type'); // no mask: a JPEG is expected
    expect(await reason('remove', { room: jpeg(W, H), mask })).toBe('mask'); // with a mask: a PNG is expected
    expect(await reason('remove', { room, mask: await rowsMask(64, 512, 320) })).toBe('mask type');
    expect(await reason('remove', { room, mask: await rowsMask(1) })).toBe('mask cover'); // 1/640 < 0.2 %
    expect(await reason('remove', { room, mask: await rowsMask(2) })).toBe('ok'); // 2/640 = 0.31 %
    expect(await reason('remove', { room, mask: await rowsMask(384) })).toBe('ok'); // exactly 60 %
    expect(await reason('remove', { room, mask: await rowsMask(385) })).toBe('mask cover');
    expect(await reason('replace', { room, mask: await rowsMask(640), item: 'rug' })).toBe('ok'); // only Remove has an upper limit
    expect(await reason('lighting', { room: jpeg(800, 600), lighting: 'night' })).toBe('room size');
  });
  it('the OpenAI body: picture, mask, fixed model and size, one JPEG', async () => {
    const checked = await checkEditForm(editForm({ room, mask: await rowsMask(64), item: 'plant' }), 'add');
    if (!checked.ok) throw new Error(checked.reason);
    const body = openAiEditDesignForm(checked, 'p');
    expect([...body.keys()]).toEqual(['model', 'image[]', 'mask', 'prompt', 'quality', 'n', 'size', 'output_format', 'output_compression']);
    expect([body.get('model'), body.get('quality'), body.get('n'), body.get('size'), body.get('output_format')]).toEqual(['gpt-image-2.5-flare', 'medium', '1', '1024x640', 'jpeg']);
  });
});

describe('handler', () => {
  it('action routes to the edit: ONE OpenAI call with the mask; the log has the tool, never the words', async () => {
    const answer = btoa(String.fromCharCode(...jpeg(W, H)));
    const { fetcher, calls } = fakeFetch(() => jsonResponse({ data: [{ b64_json: answer }] })), d = deps(fetcher);
    const response = await designHandler(d.deps)(post('design', editForm({ action: 'refine', room: png(W, H, 2), mask: await rowsMask(64), text: 'secret refine words' })));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, image: answer, width: W, height: H });
    expect(calls).toHaveLength(1);
    const sent = calls[0]!.init.body as FormData;
    expect(sent.get('mask')).toBeInstanceOf(Blob);
    expect(sent.get('prompt')).toContain('"secret refine words"');
    const text = JSON.stringify(d.logs);
    for (const s of [CODE, KEYS.openai, 'secret refine words']) expect(text).not.toContain(s);
    expect(d.logs.at(-1)).toMatchObject({ event: 'room-ai-design', data: { status: 200, action: 'refine', masked: 1 } });
  });
  it('an unknown action or a bad edit is refused with 400 and no provider call', async () => {
    const never = (() => { throw new Error('provider must not be called'); }) as unknown as typeof fetch;
    const bad = await designHandler(deps(never).deps)(post('design', editForm({ action: 'teleport', room: jpeg(W, H) })));
    expect([bad.status, await bad.json()]).toEqual([400, { ok: false, code: 'INVALID_REQUEST', reason: 'action' }]);
    const noMask = await designHandler(deps(never).deps)(post('design', editForm({ action: 'remove', room: png(W, H, 2) })));
    expect([noMask.status, await noMask.json()]).toEqual([400, { ok: false, code: 'INVALID_REQUEST', reason: 'mask' }]);
  });
});
