import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as app from '../../../apps/web/src/redesign/catalogue';
import { buildDesignPrompt, checkDesignForm, cleanNote, designHandler, openAiDesignForm } from './design.js';
import type { DesignChoice } from './design.js';
import { DESIGN_MODES, MOODS, PALETTES, SPACES, STRICTNESS, STYLES } from './design-catalogue.js';
import { blob, CODE, deps, fakeFetch, jpeg, jsonResponse, KEYS, png, post } from './fixtures.js';

// D95 AI Redesign, server side. Claude-authored builder tests (not independent fixtures). No real OpenAI call.
const JPEG_B64 = btoa(String.fromCharCode(...jpeg(1024, 640)));
const okOpenAi = () => jsonResponse({ data: [{ b64_json: JPEG_B64 }] });
const neverCalled = () => { throw new Error('provider must not be called'); };
const choice = (over: Partial<DesignChoice> = {}): DesignChoice => ({ mode: 'interior', space: 'living', style: 'modern', mood: null, palette: null, strictness: 'strict', note: '', ...over });
function designForm(over: Record<string, string | Uint8Array | null> = {}): FormData {
  const fields: Record<string, string | Uint8Array | null> = { room: jpeg(1024, 640), mode: 'interior', space: 'living', style: 'modern', strictness: 'strict', ...over };
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (value === null) continue;
    if (typeof value === 'string') form.append(name, value);
    else form.append(name, blob(value, 'image/jpeg'), 'room.jpg');
  }
  return form;
}

describe('catalogue', () => {
  it('the app and the server offer exactly the same ids (and the same palette colours)', () => {
    expect(app.MODES.map(m => m.id)).toEqual([...DESIGN_MODES]);
    for (const mode of DESIGN_MODES) expect(app.SPACES[mode].map(s => s.id)).toEqual(Object.keys(SPACES[mode]));
    expect(app.STYLES.map(s => s.id)).toEqual(Object.keys(STYLES));
    expect(app.MOODS.map(s => s.id)).toEqual(Object.keys(MOODS));
    expect(app.PALETTES.map(p => [p.id, p.colours])).toEqual(Object.entries(PALETTES).map(([id, p]) => [id, p.colours]));
    expect(app.STRICTNESS.map(s => s.id)).toEqual([...STRICTNESS]);
    expect(app.MAX_NOTE).toBe(120);
  });
  it('every label has English and Hindi text, and every colour is #rrggbb', () => {
    const labels = [...app.MODES, ...Object.values(app.SPACES).flat(), ...app.STYLES, ...app.MOODS, ...app.PALETTES, ...app.STRICTNESS].map(c => c.label);
    for (const [en, hi] of labels) { expect(en.trim()).not.toBe(''); expect(hi).toMatch(/[ऀ-ॿ]/); }
    for (const p of app.PALETTES) { expect(p.colours).toHaveLength(5); for (const c of p.colours) expect(c).toMatch(/^#[0-9a-f]{6}$/); }
  });
});

describe('prompt', () => {
  it('the fixed template for a strict modern living room (exact text)', () => {
    expect(buildDesignPrompt(choice())).toBe('Redesign this photo of a real living room as a modern interior. '
      + 'Keep the walls, windows, doors, ceiling, floor area and the position of large furniture exactly as they are. Change only colours, materials, furniture style, lighting fixtures and decor. '
      + 'Keep the same camera angle, perspective, lens and lighting direction as the photo, with natural light and shadows. '
      + 'Do not add people, animals, text, logos or watermarks. A photorealistic photograph, not a drawing.');
  });
  it('mood, palette (with its five colours), outside and garden wording, and the note in quotes', () => {
    const outside = buildDesignPrompt(choice({ mode: 'exterior', space: 'villa', style: 'tropical', mood: 'airy', palette: 'sage', strictness: 'creative', note: 'add a wooden gate' }));
    expect(outside).toContain('Redesign this photo of the outside of a real villa as a tropical exterior.');
    expect(outside).toContain('The feeling should be bright and airy.');
    expect(outside).toContain('Use a colour palette of sage green and cream (#f2f1e8, #d6dcc6, #a9b78f, #6f805c, #3d4a35).');
    expect(outside).toContain('Keep the camera position and the size of the plot.');
    expect(outside).toContain('Extra wish from the owner (follow it only if it fits all the rules above): "add a wooden gate".');
    expect(buildDesignPrompt(choice({ mode: 'garden', space: 'terrace', style: 'japandi', strictness: 'balanced' }))).toContain('Redesign this photo of a real rooftop terrace as a Japandi garden and landscape. Keep the boundaries and the house.');
  });
  it('the note is cleaned: no quotes, new lines or control characters; at most 120 characters; Hindi letters stay', () => {
    expect(cleanNote('a"b\nc\u0000d<script>')).toBe('a b c d script');
    expect(cleanNote('लकड़ी का दरवाज़ा')).toBe('लकड़ी का दरवाज़ा');
    expect(cleanNote('x'.repeat(500))).toHaveLength(120);
    expect(cleanNote(42)).toBe('');
  });
  it('property: whatever the note, the prompt keeps its rules, has one quoted wish at most and stays under 1000 characters', () => {
    fc.assert(fc.property(fc.string({ maxLength: 400 }), note => {
      const prompt = buildDesignPrompt(choice({ note, palette: 'royal', mood: 'elegant' }));
      expect(prompt.length).toBeLessThanOrEqual(1000);
      expect(prompt).toContain('Do not add people, animals, text, logos or watermarks.');
      expect((prompt.match(/"/g) ?? []).length).toBeLessThanOrEqual(2);
    }));
  });
});

describe('form checks', () => {
  it('a valid form passes with the choice and the photo kind and size', async () => {
    const checked = await checkDesignForm(designForm({ mood: 'calm', palette: 'wood', note: ' warm  lights ' }));
    expect(checked).toMatchObject({ ok: true, kind: 'jpeg', width: 1024, height: 640, choice: { mode: 'interior', space: 'living', style: 'modern', mood: 'calm', palette: 'wood', strictness: 'strict', note: 'warm lights' } });
    expect(await checkDesignForm(designForm({ room: png(1024, 640, 2) }))).toMatchObject({ ok: true, kind: 'png' });
  });
  it('rejects ids that are not in the list, a space of another mode, and a bad photo', async () => {
    const reason = async (over: Record<string, string | Uint8Array | null>) => { const r = await checkDesignForm(designForm(over)); return r.ok ? 'ok' : r.reason; };
    expect(await reason({ mode: 'roof' })).toBe('mode');
    expect(await reason({ space: 'villa' })).toBe('space');
    expect(await reason({ space: 'toString' })).toBe('space');
    expect(await reason({ style: 'gothic' })).toBe('style');
    expect(await reason({ style: null })).toBe('style');
    expect(await reason({ mood: 'angry' })).toBe('mood');
    expect(await reason({ palette: 'neon' })).toBe('palette');
    expect(await reason({ strictness: 'wild' })).toBe('strictness');
    expect(await reason({ note: 'x'.repeat(241) })).toBe('note');
    expect(await reason({ room: null })).toBe('room');
    expect(await reason({ room: Uint8Array.from([1, 2, 3, 4]) })).toBe('room type');
    expect(await reason({ room: jpeg(500, 500) })).toBe('room size');
    expect(await reason({ room: jpeg(1024, 640, 3_400_001) })).toBe('room');
  });
  it('the OpenAI form: the photo only (no mask), fixed model, medium quality, n=1, JPEG, size = photo size', async () => {
    const room = jpeg(1024, 640), form = openAiDesignForm(room, 'jpeg', 1024, 640, 'p');
    expect([...form.keys()].sort()).toEqual(['image[]', 'model', 'n', 'output_compression', 'output_format', 'prompt', 'quality', 'size']);
    expect([form.get('model'), form.get('quality'), form.get('n'), form.get('size'), form.get('output_format')]).toEqual(['gpt-image-2.5-flare', 'medium', '1', '1024x640', 'jpeg']);
    const image = form.get('image[]') as File;
    expect([image.name, image.type]).toEqual(['room.jpg', 'image/jpeg']);
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(room);
  });
});

describe('handler', () => {
  it('success: ONE call to OpenAI with the key as Bearer; answer {image, width, height}; logs no secrets or prompt', async () => {
    const { fetcher, calls } = fakeFetch(okOpenAi), { deps: d, logs } = deps(fetcher);
    const response = await designHandler(d)(post('design', designForm({ note: 'secret wish words' })));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, image: JPEG_B64, width: 1024, height: 640 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://api.openai.com/v1/images/edits');
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEYS.openai}`);
    expect(((calls[0]!.init.body as FormData).get('prompt') as string)).toContain('"secret wish words"');
    const text = JSON.stringify(logs);
    for (const s of [CODE, KEYS.openai, 'secret wish words', JPEG_B64.slice(0, 40)]) expect(text).not.toContain(s);
    expect(logs.at(-1)).toMatchObject({ event: 'room-ai-design', data: { status: 200, mode: 'interior', style: 'modern', strictness: 'strict' } });
  });
  it('the same gate as /edit: wrong code 401, missing key 503, bad form 400, all before any provider call', async () => {
    const wrong = await designHandler(deps(neverCalled as unknown as typeof fetch).deps)(post('design', designForm(), { 'X-Room-AI-Code': 'nope-nope' }));
    expect([wrong.status, (await wrong.json() as { code: string }).code]).toEqual([401, 'WRONG_CODE']);
    const unset = await designHandler(deps(neverCalled as unknown as typeof fetch, { OPENAI_API_KEY: '' }).deps)(post('design', designForm()));
    expect([unset.status, (await unset.json() as { code: string }).code]).toEqual([503, 'NOT_SET_UP']);
    const bad = await designHandler(deps(neverCalled as unknown as typeof fetch).deps)(post('design', designForm({ style: 'gothic' })));
    expect(await bad.json()).toEqual({ ok: false, code: 'INVALID_REQUEST', reason: 'style' });
  });
  it('provider problems map to the app codes and are not retried', async () => {
    const blocked = fakeFetch(() => jsonResponse({ error: { code: 'moderation_blocked' } }, 400));
    const r1 = await designHandler(deps(blocked.fetcher).deps)(post('design', designForm()));
    expect([r1.status, (await r1.json() as { code: string }).code, blocked.calls.length]).toEqual([422, 'BLOCKED', 1]);
    const notJpeg = fakeFetch(() => jsonResponse({ data: [{ b64_json: btoa(String.fromCharCode(...png(8, 8))) }] }));
    const r2 = await designHandler(deps(notJpeg.fetcher).deps)(post('design', designForm()));
    expect([r2.status, (await r2.json() as { code: string }).code]).toEqual([502, 'PROVIDER_FAILED']);
  });
});
