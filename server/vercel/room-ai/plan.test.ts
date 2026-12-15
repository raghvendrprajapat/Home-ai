import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { gate } from './guard.js';
import { mapOpenAiError } from './openai.js';
import { answerText, checkPlanForm, cleanAnalysis, cleanGuide, MAX_OUTPUT_TOKENS, mentionsWiring, planHandler, responsesBody, RESPONSES_URL } from './plan.js';
import { ANALYSE_SCHEMA, CHANGE_KINDS, GENERAL, GUIDE_SCHEMA, HELP_FLOOR, HELPS, INSPIRATION_SCHEMA, PHASES, PLAN_MODEL, TARGETS } from './plan-schema.js';
import type { ChangeKind, GuideInput, Help } from './plan-schema.js';
import { blob, CODE, deps, fakeFetch, jpeg, jsonResponse, KEYS, png, post } from './fixtures.js';

// D109 "Make this design a reality", server side. Claude-authored builder tests (not independent fixtures).
// Every expected value below is written by hand from the rules in plan.ts / plan-schema.ts, not computed by them.
// No real OpenAI call: every provider answer comes from fakeFetch.

const neverCalled = (() => { throw new Error('provider must not be called'); }) as unknown as typeof fetch;
const BEFORE = jpeg(1024, 768), AFTER = jpeg(768, 1024, 5), PHOTO = jpeg(1200, 900, 3);
/** Independent base64 (Node Buffer), not the code's bytesToBase64. */
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

type Field = string | Uint8Array | null;
function form(fields: Record<string, Field>): FormData {
  const f = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (value === null) continue;
    if (typeof value === 'string') f.append(name, value);
    else f.append(name, blob(value, 'image/jpeg'), `${name}.jpg`);
  }
  return f;
}
const analyseForm = (over: Record<string, Field> = {}) => form({ step: 'analyse', lang: 'en', before: BEFORE, after: AFTER, known: '[]', ...over });
const inspirationForm = (over: Record<string, Field> = {}) => form({ step: 'inspiration', lang: 'en', photo: PHOTO, ...over });
const change = (over: Record<string, unknown> = {}) => ({ id: 'c1', kind: 'paint', target: 'wall', existing: 'cream paint', desired: 'sage green paint', areaSqFt: 120, level: 'standard', ...over });
const plan = (over: Record<string, unknown> = {}) => ({ changes: [change()], roomFt: { length: 12, width: 10, height: 9.5 }, tier: 'balanced', ...over });
const guideForm = (over: Record<string, Field> = {}, p: unknown = plan()) => form({ step: 'guide', lang: 'en', plan: JSON.stringify(p), ...over });
const reason = async (f: FormData) => { const r = await checkPlanForm(f); return r.ok ? 'ok' : r.reason; };
const lead = async (f: FormData) => { const r = await checkPlanForm(f); if (!r.ok) throw new Error(`form rejected: ${r.reason}`); return r; };

/** A completed Responses API answer whose output_text is the given JSON. */
const answer = (body: unknown, over: Record<string, unknown> = {}) => jsonResponse({ id: 'resp_test', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(body) }] }], ...over });
const codeOf = async (r: Response) => [r.status, (await r.json() as { code?: string }).code];

const guideInput = (changes: { id: string; kind: ChangeKind }[]): GuideInput => ({
  changes: changes.map(c => ({ id: c.id, kind: c.kind, target: 'wall', existing: '', desired: '', areaSqFt: null, level: '' })),
  keep: [], roomFt: { length: null, width: null, height: null }, tier: 'balanced', lang: 'en',
});
const rank = (h: Help) => HELPS.indexOf(h);

describe('gate for /plan', () => {
  it('a wrong code is 401 WRONG_CODE and the provider is never called; only the status is logged', async () => {
    const { deps: d, logs } = deps(neverCalled);
    const r = await planHandler(d)(post('plan', guideForm(), { 'X-Room-AI-Code': 'not-the-code' }));
    expect(await codeOf(r)).toEqual([401, 'WRONG_CODE']);
    expect(logs).toEqual([{ event: 'room-ai-plan', data: { status: 401 } }]);
  });
  it('the OpenAI key is the one needed: missing OpenAI key → 503 NOT_SET_UP; a missing fal key does not matter', async () => {
    const unset = await planHandler(deps(neverCalled, { OPENAI_API_KEY: '  ' }).deps)(post('plan', guideForm()));
    expect(await codeOf(unset)).toEqual([503, 'NOT_SET_UP']);
    const { fetcher, calls } = fakeFetch(() => answer({ tasks: [] }));
    const noFal = await planHandler(deps(fetcher, { FAL_KEY: undefined }).deps)(post('plan', guideForm()));
    expect(noFal.status).toBe(200);
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEYS.openai}`);
  });
  it('the plan window allows 10 calls per minute, then 429 BUSY; it frees up after a minute', async () => {
    const { deps: d, at } = deps(neverCalled), handler = planHandler(d);
    // A bad step fails AFTER the gate (400), so each call counts in the window without a provider call.
    for (let i = 0; i < 10; i++) expect((await handler(post('plan', form({ step: 'nope' })))).status).toBe(400);
    expect(await codeOf(await handler(post('plan', form({ step: 'nope' }))))).toEqual([429, 'BUSY']);
    at.now += 60_000;
    expect((await handler(post('plan', form({ step: 'nope' })))).status).toBe(400);
  });
  it('a full plan window does not consume or block the edit (openai) or segment (fal) windows', async () => {
    const { deps: d } = deps(neverCalled), handler = planHandler(d);
    for (let i = 0; i < 11; i++) await handler(post('plan', form({ step: 'nope' })));
    expect(d.limits.plan.full(d.now())).toBe(true);
    expect(d.limits.edit.full(d.now())).toBe(false);
    expect(d.limits.segment.full(d.now())).toBe(false);
    const edit = await gate(post('edit', form({ x: 'y' })), d, 'openai', 1000);
    expect(edit).not.toBeInstanceOf(Response);
    const seg = await gate(post('segment', form({ x: 'y' })), d, 'fal', 1000);
    expect(seg).not.toBeInstanceOf(Response);
    // The edit window still has its own 6: five more fit, the 7th call is refused.
    for (let i = 0; i < 5; i++) expect(d.limits.edit.take(d.now())).toBe(true);
    expect(d.limits.edit.take(d.now())).toBe(false);
  });
  it('the plan gate gives the OpenAI key, not the fal key', async () => {
    const { deps: d } = deps(neverCalled);
    const passed = await gate(post('plan', form({ x: 'y' })), d, 'plan', 1000);
    expect(passed).not.toBeInstanceOf(Response);
    expect((passed as { key: string }).key).toBe(KEYS.openai);
  });
});

describe('checkPlanForm', () => {
  it('analyse: both JPEGs, known kinds (extra fields stripped), lang', async () => {
    const r = await checkPlanForm(analyseForm({ lang: 'hi', known: JSON.stringify([{ kind: 'paint', target: 'wall', note: 'x' }, { kind: 'ceiling', target: 'ceiling' }]) }));
    expect(r).toEqual({ ok: true, step: 'analyse', lang: 'hi', before: BEFORE, after: AFTER, known: [{ kind: 'paint', target: 'wall' }, { kind: 'ceiling', target: 'ceiling' }] });
  });
  it('analyse: known and lang may be left out (known = [], lang = en)', async () => {
    expect(await checkPlanForm(analyseForm({ known: null, lang: null }))).toMatchObject({ ok: true, step: 'analyse', lang: 'en', known: [] });
  });
  it('inspiration: one JPEG photo', async () => {
    expect(await checkPlanForm(inspirationForm({ lang: 'hi' }))).toEqual({ ok: true, step: 'inspiration', lang: 'hi', photo: PHOTO });
  });
  it('guide: the plan is checked and cleaned (area rounded, room to 0.1 ft, null sizes allowed, lang copied into the input)', async () => {
    const p = plan({ changes: [change({ areaSqFt: 120.4, existing: '  old   <b>cream</b> paint ', level: 'premium matt' }), change({ id: 'c_2-B', kind: 'floor-tiles', target: 'floor', areaSqFt: null })],
      roomFt: { length: 12.34, width: null, height: 9.56 }, tier: 'premium' });
    const r = await checkPlanForm(guideForm({ lang: 'hi' }, p));
    expect(r).toEqual({ ok: true, step: 'guide', lang: 'hi', input: {
      changes: [
        { id: 'c1', kind: 'paint', target: 'wall', existing: 'old b cream /b paint', desired: 'sage green paint', areaSqFt: 120, level: 'premium matt' },
        { id: 'c_2-B', kind: 'floor-tiles', target: 'floor', existing: 'cream paint', desired: 'sage green paint', areaSqFt: null, level: 'standard' },
      ],
      keep: [], roomFt: { length: 12.3, width: null, height: 9.6 }, tier: 'premium', lang: 'hi' } });
  });
  it('guide: 12 changes is the most allowed; a room side of exactly 100 ft is allowed', async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => change({ id: `c${i}` }));
    expect(await reason(guideForm({}, plan({ changes: twelve, roomFt: { length: 100, width: 10, height: 10 } })))).toBe('ok');
  });
  it('rejects an unknown or missing step and a bad lang', async () => {
    expect(await reason(form({ step: 'render' }))).toBe('step');
    expect(await reason(form({ step: 'toString' }))).toBe('step');
    expect(await reason(form({ lang: 'en' }))).toBe('step');
    expect(await reason(guideForm({ lang: 'fr' }))).toBe('lang');
    expect(await reason(guideForm({ lang: 'EN' }))).toBe('lang');
    expect(await reason(analyseForm({ lang: 'xx' }))).toBe('lang');
  });
  it('rejects a PNG instead of a JPEG, a JPEG over 1536 px, an image over 1.6 MB, a missing or broken image', async () => {
    expect(await reason(analyseForm({ before: png(1024, 768, 2) }))).toBe('before');
    expect(await reason(analyseForm({ after: png(1024, 768, 2) }))).toBe('after');
    expect(await reason(analyseForm({ before: jpeg(1537, 800) }))).toBe('before');
    expect(await reason(analyseForm({ after: jpeg(800, 1537) }))).toBe('after');
    expect(await reason(inspirationForm({ photo: jpeg(2048, 1536) }))).toBe('photo');
    // jpeg() is 41 bytes + padding: 1 600 000 bytes exactly passes, one more byte fails.
    expect(await reason(analyseForm({ before: jpeg(800, 600, 1_600_000 - 41) }))).toBe('ok');
    expect(await reason(analyseForm({ before: jpeg(800, 600, 1_600_001 - 41) }))).toBe('before');
    expect(await reason(inspirationForm({ photo: jpeg(800, 600, 1_600_001 - 41) }))).toBe('photo');
    expect(await reason(analyseForm({ before: jpeg(1536, 1536) }))).toBe('ok');
    expect(await reason(analyseForm({ after: null }))).toBe('after');
    expect(await reason(analyseForm({ before: 'not a file' }))).toBe('before');
    expect(await reason(inspirationForm({ photo: Uint8Array.from([1, 2, 3, 4]) }))).toBe('photo');
  });
  it('rejects more than 6 fields', async () => {
    const f = analyseForm();
    f.append('extra', '1'); // 6 fields: still fine
    expect(await reason(f)).toBe('ok');
    f.append('extra2', '1');
    expect(await reason(f)).toBe('fields');
  });
  it('rejects bad known JSON, an unknown kind or target, a non-list and more than 20 entries', async () => {
    expect(await reason(analyseForm({ known: '{not json' }))).toBe('known');
    expect(await reason(analyseForm({ known: JSON.stringify([{ kind: 'jacuzzi', target: 'wall' }]) }))).toBe('known');
    expect(await reason(analyseForm({ known: JSON.stringify([{ kind: 'paint', target: 'roof' }]) }))).toBe('known');
    expect(await reason(analyseForm({ known: JSON.stringify([null]) }))).toBe('known');
    expect(await reason(analyseForm({ known: JSON.stringify({ kind: 'paint', target: 'wall' }) }))).toBe('known');
    const many = Array.from({ length: 21 }, () => ({ kind: 'paint', target: 'wall' }));
    expect(await reason(analyseForm({ known: JSON.stringify(many) }))).toBe('known');
    expect(await reason(analyseForm({ known: JSON.stringify(many.slice(0, 20)) }))).toBe('ok');
  });
  it('rejects a bad guide plan', async () => {
    expect(await reason(form({ step: 'guide' }))).toBe('plan');
    expect(await reason(form({ step: 'guide', plan: '{oops' }))).toBe('plan');
    expect(await reason(guideForm({}, plan({ tier: 'luxury' })))).toBe('tier');
    expect(await reason(guideForm({}, plan({ tier: undefined })))).toBe('tier');
    expect(await reason(guideForm({}, plan({ changes: [change(), change()] })))).toBe('changes'); // duplicate ids
    expect(await reason(guideForm({}, plan({ changes: [change({ id: 'a b' })] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: [change({ id: 'x;drop' })] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: [change({ id: '' })] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: [change({ id: 'x'.repeat(41) })] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: [change({ id: 7 })] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: [] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: Array.from({ length: 13 }, (_, i) => change({ id: `c${i}` })) })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: [change({ areaSqFt: '120' })] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: [change({ areaSqFt: -1 })] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: [change({ areaSqFt: 20_001 })] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: [change({ kind: 'plumbing' })] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ changes: [change({ target: 'roof' })] })))).toBe('changes');
    expect(await reason(guideForm({}, plan({ roomFt: { length: 100.1, width: 10, height: 9 } })))).toBe('room');
    expect(await reason(guideForm({}, plan({ roomFt: { length: 12, width: 0, height: 9 } })))).toBe('room');
    expect(await reason(guideForm({}, plan({ roomFt: { length: 12, width: '10', height: 9 } })))).toBe('room');
    expect(await reason(guideForm({}, plan({ roomFt: { length: 12, width: 10 } })))).toBe('room');
    expect(await reason(guideForm({}, plan({ roomFt: null })))).toBe('room');
  });
});

describe('responsesBody', () => {
  it('analyse: exact shape, the two photos as JPEG data URLs in order before → after', async () => {
    const l = await lead(analyseForm({ known: JSON.stringify([{ kind: 'paint', target: 'wall' }]) }));
    const body = responsesBody(l);
    expect(Object.keys(body).sort()).toEqual(['input', 'max_output_tokens', 'model', 'store', 'text']);
    expect(body.model).toBe(PLAN_MODEL);
    expect(body.store).toBe(false);
    expect(body.max_output_tokens).toBe(2500);
    expect(body.text).toEqual({ format: { type: 'json_schema', name: 'room_changes', schema: ANALYSE_SCHEMA, strict: true } });
    const input = body.input as { role: string; content: { type: string; text?: string; image_url?: string }[] }[];
    expect(input).toHaveLength(1);
    expect(input[0]!.role).toBe('user');
    const content = input[0]!.content;
    expect(content.map(c => c.type)).toEqual(['input_text', 'input_image', 'input_image']);
    expect(content[0]!.text).toContain('paint on wall');
    expect(content[1]!.image_url).toBe(`data:image/jpeg;base64,${b64(BEFORE)}`);
    expect(content[2]!.image_url).toBe(`data:image/jpeg;base64,${b64(AFTER)}`);
  });
  it('inspiration: one photo, 600 tokens; guide: text only, 9000 tokens', async () => {
    const insp = responsesBody(await lead(inspirationForm()));
    expect(insp.max_output_tokens).toBe(600);
    expect(insp.text).toEqual({ format: { type: 'json_schema', name: 'inspiration', schema: INSPIRATION_SCHEMA, strict: true } });
    const ic = (insp.input as { content: { type: string; image_url?: string }[] }[])[0]!.content;
    expect(ic.map(c => c.type)).toEqual(['input_text', 'input_image']);
    expect(ic[1]!.image_url).toBe(`data:image/jpeg;base64,${b64(PHOTO)}`);
    const guide = responsesBody(await lead(guideForm()));
    expect(guide.max_output_tokens).toBe(9000);
    expect(guide.model).toBe(PLAN_MODEL);
    expect(guide.store).toBe(false);
    expect(guide.text).toEqual({ format: { type: 'json_schema', name: 'renovation_guide', schema: GUIDE_SCHEMA, strict: true } });
    const gc = (guide.input as { role: string; content: { type: string }[] }[])[0]!;
    expect(gc.role).toBe('user');
    expect(gc.content.map(c => c.type)).toEqual(['input_text']);
    expect(MAX_OUTPUT_TOKENS).toEqual({ analyse: 2500, inspiration: 600, guide: 9000 });
  });
  it('the handler POSTs that body to the Responses URL with the env key as Bearer; extra caller fields cannot change the model', async () => {
    const { fetcher, calls } = fakeFetch(() => answer({ changes: [], notes: [] })), { deps: d } = deps(fetcher);
    const r = await planHandler(d)(post('plan', analyseForm({ model: 'gpt-expensive' })));
    expect(r.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://api.openai.com/v1/responses');
    expect(RESPONSES_URL).toBe('https://api.openai.com/v1/responses');
    expect(calls[0]!.init.method).toBe('POST');
    expect(calls[0]!.init.headers).toEqual({ Authorization: `Bearer ${KEYS.openai}`, 'Content-Type': 'application/json' });
    const sent = JSON.parse(calls[0]!.init.body as string) as { model: string; store: boolean; input: { content: { image_url?: string }[] }[] };
    expect(sent.model).toBe(PLAN_MODEL);
    expect(sent.store).toBe(false);
    expect(sent.input[0]!.content.filter(c => c.image_url).map(c => c.image_url)).toEqual([`data:image/jpeg;base64,${b64(BEFORE)}`, `data:image/jpeg;base64,${b64(AFTER)}`]);
  });
  it('every object in every schema has additionalProperties:false and requires all its properties (strict mode), with an object root', () => {
    const problems: string[] = [];
    let objects = 0;
    const walk = (node: unknown, path: string) => {
      if (Array.isArray(node)) { node.forEach((n, i) => walk(n, `${path}[${i}]`)); return; }
      if (!node || typeof node !== 'object') return;
      const o = node as Record<string, unknown>;
      if (o.type === 'object' || 'properties' in o) {
        objects++;
        if (o.additionalProperties !== false) problems.push(`${path}: additionalProperties`);
        const keys = Object.keys((o.properties ?? {}) as object).sort();
        if (!Array.isArray(o.required) || JSON.stringify([...(o.required as string[])].sort()) !== JSON.stringify(keys)) problems.push(`${path}: required`);
      }
      for (const [k, v] of Object.entries(o)) walk(v, `${path}.${k}`);
    };
    for (const [name, schema] of Object.entries({ ANALYSE_SCHEMA, INSPIRATION_SCHEMA, GUIDE_SCHEMA })) {
      expect((schema as { type: string }).type).toBe('object');
      walk(schema, name);
    }
    expect(problems).toEqual([]);
    expect(objects).toBe(7); // analyse root, change, note; inspiration root; guide root, task, material
  });
});

describe('answerText and provider problems', () => {
  it('completed + output_text gives the text; a refusal gives "refused"; incomplete or odd answers give null', () => {
    const ok = { status: 'completed', output: [{ type: 'reasoning', summary: [] }, { type: 'message', content: [{ type: 'output_text', text: '{"a":1}' }] }] };
    expect(answerText(ok)).toBe('{"a":1}');
    expect(answerText({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] })).toBe('refused');
    expect(answerText({ status: 'incomplete', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"a":' }] }] })).toBeNull();
    expect(answerText({ status: 'completed', output: [] })).toBeNull();
    expect(answerText({ status: 'completed' })).toBeNull();
    expect(answerText({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 5 }] }] })).toBeNull();
    expect(answerText(null)).toBeNull();
    expect(answerText('text')).toBeNull();
  });
  const run = async (provider: (url: string, init: RequestInit) => Response | Promise<Response>, f: FormData = guideForm()) => {
    const { fetcher, calls } = fakeFetch(provider), { deps: d, logs } = deps(fetcher);
    const r = await planHandler(d)(post('plan', f));
    return { r, calls, logs };
  };
  it('a refusal → 422 BLOCKED', async () => {
    const { r } = await run(() => jsonResponse({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'I cannot help' }] }] }));
    expect(await codeOf(r)).toEqual([422, 'BLOCKED']);
  });
  it('status incomplete → 502 PROVIDER_FAILED; non-JSON text → 502; a JSON number → 502', async () => {
    const { r: a } = await run(() => answer({ tasks: [] }, { status: 'incomplete' }));
    expect(await codeOf(a)).toEqual([502, 'PROVIDER_FAILED']);
    const { r: b } = await run(() => jsonResponse({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'Here is your guide!' }] }] }));
    expect(await codeOf(b)).toEqual([502, 'PROVIDER_FAILED']);
    const { r: c } = await run(() => jsonResponse({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '42' }] }] }));
    expect(await codeOf(c)).toEqual([502, 'PROVIDER_FAILED']);
  });
  it('provider 429 → 429 BUSY; insufficient_quota → 402 BUDGET; 401 → 503 NOT_SET_UP; 500 → 502; each called once (no retry)', async () => {
    const busy = await run(() => jsonResponse({ error: { code: 'rate_limit_exceeded', message: 'slow down' } }, 429));
    expect(await codeOf(busy.r)).toEqual([429, 'BUSY']);
    expect(busy.calls).toHaveLength(1);
    const budget = await run(() => jsonResponse({ error: { code: 'insufficient_quota', type: 'insufficient_quota' } }, 429));
    expect(await codeOf(budget.r)).toEqual([402, 'BUDGET']);
    const auth = await run(() => jsonResponse({ error: { code: 'invalid_api_key' } }, 401));
    expect(await codeOf(auth.r)).toEqual([503, 'NOT_SET_UP']);
    const broken = await run(() => new Response('oops', { status: 500 }));
    expect(await codeOf(broken.r)).toEqual([502, 'PROVIDER_FAILED']);
    expect(mapOpenAiError(429, { error: { code: 'insufficient_quota' } })).toEqual({ code: 'BUDGET', status: 402, providerCode: 'insufficient_quota' });
  });
  it('a timeout → 504 TIMEOUT; an unreachable provider → 502', async () => {
    const t = await run(() => { throw new DOMException('timeout', 'TimeoutError'); });
    expect(await codeOf(t.r)).toEqual([504, 'TIMEOUT']);
    expect(t.logs.at(-1)).toEqual({ event: 'room-ai-plan', data: { status: 504, code: 'TIMEOUT', ms: 0, step: 'guide' } });
    const u = await run(() => { throw new TypeError('fetch failed'); });
    expect(await codeOf(u.r)).toEqual([502, 'PROVIDER_FAILED']);
  });
  it('a bad form is 400 INVALID_REQUEST with the reason, before any provider call', async () => {
    const { deps: d } = deps(neverCalled);
    const r = await planHandler(d)(post('plan', guideForm({}, plan({ tier: 'gold' }))));
    expect([r.status, await r.json()]).toEqual([400, { ok: false, code: 'INVALID_REQUEST', reason: 'tier' }]);
  });
});

describe('cleanAnalysis', () => {
  it('keeps only known enums, drops duplicates of known and of each other, cuts lengths, removes prices', () => {
    const raw = {
      changes: [
        { kind: 'paint', target: 'wall', existing: 'cream', desired: 'sage', confidence: 'high' }, // already known
        { kind: 'floor-tiles', target: 'floor', existing: 'y'.repeat(200), desired: 'Italian marble ₹ 5,000 per box', confidence: 'medium' },
        { kind: 'floor-tiles', target: 'floor', existing: 'again', desired: 'again', confidence: 'high' }, // duplicate
        { kind: 'jacuzzi', target: 'floor', existing: 'a', desired: 'b', confidence: 'high' },
        { kind: 'paint', target: 'roof', existing: 'a', desired: 'b', confidence: 'high' },
        { kind: 'ceiling', target: 'ceiling', existing: 'a', desired: 'b', confidence: 'certain' },
        { kind: 'ceiling', target: 'ceiling', existing: 'plain white', desired: 'Rs. 200 cove lights', confidence: 'low' },
        { kind: 'decor', target: 'other', existing: 'bare', desired: 'plants for 500 rupees', confidence: 'high' },
        null, 'paint',
      ],
      notes: [
        { kind: 'fit', text: 'The sofa may not fit the alcove' },
        { kind: 'other', text: 'New wiring is needed for the cove lights' },
        { kind: 'surface', text: 'Use a wire brush on the damp patch first' },
        { kind: 'gossip', text: 'nice room' },
        { kind: 'door', text: '   ' },
        { kind: 'ceiling', text: 'Replace the MCB before the ceiling work' },
      ],
    };
    expect(cleanAnalysis(raw, [{ kind: 'paint', target: 'wall' }])).toEqual({
      changes: [
        { kind: 'floor-tiles', target: 'floor', existing: 'y'.repeat(80), desired: 'Italian marble per box', confidence: 'medium' },
        { kind: 'ceiling', target: 'ceiling', existing: 'plain white', desired: 'cove lights', confidence: 'low' },
        { kind: 'decor', target: 'other', existing: 'bare', desired: 'plants for', confidence: 'high' },
      ],
      notes: [
        { kind: 'fit', text: 'The sofa may not fit the alcove' },
        { kind: 'surface', text: 'Use a wire brush on the damp patch first' },
      ],
    });
  });
  it('caps counts: at most 12 changes and 8 notes; text at most 300', () => {
    const pairs = CHANGE_KINDS.flatMap(kind => TARGETS.map(target => ({ kind, target }))).slice(0, 20);
    const out = cleanAnalysis({ changes: pairs.map(p => ({ ...p, existing: 'a', desired: 'b', confidence: 'high' })), notes: Array.from({ length: 20 }, (_, i) => ({ kind: 'fit', text: `note ${i} ${'z'.repeat(400)}` })) }, []);
    expect(out.changes).toHaveLength(12);
    expect(out.notes).toHaveLength(8);
    for (const n of out.notes) expect(n.text.length).toBeLessThanOrEqual(300);
  });
  it('garbage gives empty lists', () => {
    expect(cleanAnalysis(null, [])).toEqual({ changes: [], notes: [] });
    expect(cleanAnalysis({ changes: 'x', notes: 5 }, [])).toEqual({ changes: [], notes: [] });
  });
});

describe('cleanGuide safety', () => {
  const input = guideInput([{ id: 'c-paint', kind: 'paint' }, { id: 'c-floor', kind: 'floor-tiles' }, { id: 'c-ceil', kind: 'ceiling' }, { id: 'c-elec', kind: 'electrical' }]);
  const base = { phase: 'B', title: 'Task', why: '', where: '', materials: [], tools: [], prep: [], steps: [], help: 'diy', helpWhy: '', dependsOn: [], output: '', checklist: [], cautions: [], general: null, changeIds: [] as string[] };
  const raw = { tasks: [
    { ...base, ref: 'protect', general: 'protect', phase: 'A', steps: ['Cover the floor with old sheets'] },
    { ...base, ref: 'ghost', changeIds: ['c-unknown'] },
    { ...base, ref: 'ghost2', changeIds: ['c-unknown'], general: 'clean', phase: 'D' },
    { ...base, ref: 'tiles', changeIds: ['c-floor'], phase: 'C', dependsOn: ['protect', 'ghost', 'tiles', 'nowhere', 'protect'] },
    { ...base, ref: 'ceil', changeIds: ['c-ceil'], help: 'pro-recommended' },
    { ...base, ref: 'elec', changeIds: ['c-elec', 'c-paint'], title: 'Call a licensed electrician', materials: [{ name: 'Copper cable', purpose: 'new points' }], tools: ['Tester'], prep: ['Switch off the main'], steps: ['Connect the live wire to the switch', 'Fix the socket plate'], dependsOn: ['ceil'] },
    { ...base, ref: 'paint', changeIds: ['c-paint', 'c-paint', 'c-unknown'], phase: 'C', help: 'pro-required', why: 'Costs Rs. 200 per litre', helpWhy: 'Labour ₹ 5,000 extra', output: 'Done for 500 rupees',
      steps: ['Use a wire brush to clean the wall', 'Connect the live wire to the new socket', 'Replace the MCB before painting', 'वायरिंग करें और फिर पेंट करें', 'Apply two coats of paint'],
      materials: [{ name: 'Emulsion paint 20 litres', purpose: 'Covers 120 sq ft of wall' }, { name: 'Wall putty 5 bags', purpose: 'Fill cracks' }, { name: 'सफेद सीमेंट 10 किलो', purpose: 'Base coat' }, { name: 'Primer ₹ 1,200', purpose: 'Seal the wall' }],
      tools: ['Roller', 'Wire stripper'], checklist: ['No patches', 'Check the circuit'], dependsOn: ['tiles', 'ceil', 'paint'] },
    { ...base, ref: 'odd', changeIds: ['c-paint'], phase: 'Z' },
  ] };
  const out = cleanGuide(raw, input).tasks;

  it('drops tasks for unknown change ids (unless general) and tasks with a bad phase; renames to t1..tn', () => {
    expect(out.map(t => [t.id, t.changeIds, t.general])).toEqual([
      ['t1', [], 'protect'], ['t2', [], 'clean'], ['t3', ['c-floor'], null], ['t4', ['c-ceil'], null], ['t5', ['c-elec', 'c-paint'], null], ['t6', ['c-paint'], null],
    ]);
  });
  it('help is raised to the safety floor: floor tiles diy → pro-recommended, ceiling → pro-required; a higher AI choice is kept; no link → as given', () => {
    expect(out.map(t => t.help)).toEqual(['diy', 'diy', 'pro-recommended', 'pro-required', 'pro-required', 'pro-required']);
    const odd = cleanGuide({ tasks: [{ ...base, ref: 'a', changeIds: ['c-paint'], help: 'maybe' }] }, input).tasks;
    expect(odd[0]!.help).toBe('pro-recommended');
  });
  it('an electrical change gives an electrician card: pro-required, no materials, tools, prep or steps whatever the AI wrote', () => {
    const e = out[4]!;
    expect(e).toMatchObject({ electrician: true, help: 'pro-required', materials: [], tools: [], prep: [], steps: [], wiringRemoved: false });
    expect(out.filter(t => t.electrician).map(t => t.id)).toEqual(['t5']);
  });
  it('wiring sentences are removed from other tasks (English and Hindi) and flagged; a wire brush stays', () => {
    const p = out[5]!;
    expect(p.steps).toEqual(['Use a wire brush to clean the wall', 'Apply two coats of paint']);
    expect(p.wiringRemoved).toBe(true);
    expect(p.tools).toEqual(['Roller']);
    expect(p.checklist).toEqual(['No patches']);
    expect(out[0]!.wiringRemoved).toBe(false);
    expect(mentionsWiring('use a wire brush to clean the wall')).toBe(false);
    for (const s of ['connect the live wire', 'replace the MCB', 'वायरिंग करें', 'Rewire the room', 'add a new circuit']) expect(mentionsWiring(s)).toBe(true);
  });
  it('quantities are cut from material names and purposes; prices are removed everywhere', () => {
    const p = out[5]!;
    expect(p.materials).toEqual([
      { name: 'Emulsion paint', purpose: 'Covers of wall' }, { name: 'Wall putty', purpose: 'Fill cracks' }, { name: 'सफेद सीमेंट', purpose: 'Base coat' }, { name: 'Primer', purpose: 'Seal the wall' },
    ]);
    expect([p.why, p.helpWhy, p.output]).toEqual(['Costs per litre', 'Labour extra', 'Done for']);
    expect(JSON.stringify(out)).not.toMatch(/₹|\brs\.|rupee|5,000|1,200/i);
  });
  it('dependsOn is remapped to the new ids; self, dropped and unknown refs are removed; no duplicates', () => {
    expect(out.map(t => t.dependsOn)).toEqual([[], [], ['t1'], [], ['t4'], ['t3', 't4']]);
  });
  it('counts are capped: at most 24 tasks, 10 steps, 10 materials', () => {
    const many = cleanGuide({ tasks: Array.from({ length: 30 }, (_, i) => ({ ...base, ref: `r${i}`, changeIds: ['c-paint'],
      steps: Array.from({ length: 15 }, (__, j) => `Step ${j}`), materials: Array.from({ length: 15 }, (__, j) => ({ name: `Thing ${j}`, purpose: '' })) })) }, input).tasks;
    expect(many).toHaveLength(24);
    expect(many.at(-1)!.id).toBe('t24');
    for (const t of many) { expect(t.steps).toHaveLength(10); expect(t.materials).toHaveLength(10); }
    expect(many[0]!.steps[9]).toBe('Step 9');
  });
  it('a price hidden behind markup characters is still removed (cleaning must not re-join a price)', () => {
    // tidy() removes prices BEFORE cleanPlanText turns {, <, ` and control characters into spaces, so "₹{5,000}" comes out as "₹ 5,000".
    const t = cleanGuide({ tasks: [{ ...base, ref: 'a', changeIds: ['c-paint'], title: 'Paint ₹{5,000}', why: 'Rs.<200> a litre', steps: ['Buy it for ₹\u00075000'] }] }, input).tasks[0]!;
    expect(t.title).not.toMatch(/₹|\d/);
    expect(t.why).not.toMatch(/rs\.|\d/i);
    expect(t.steps.join(' ')).not.toMatch(/₹|\d/);
    const a = cleanAnalysis({ changes: [{ kind: 'paint', target: 'wall', existing: 'x', desired: 'Teal ₹{900}', confidence: 'high' }], notes: [] }, []);
    expect(a.changes[0]!.desired).not.toMatch(/₹|\d/);
  });
});

describe('handler logs', () => {
  it('a successful guide call logs only event, status, ms, step and count: no guide text, change words, key or code', async () => {
    const guide = { tasks: [{ ref: 't1', changeIds: ['c1'], general: null, phase: 'C', title: 'Roll the secret-guide-title colour', why: 'secret-why-words', where: '', materials: [], tools: [], prep: [], steps: ['secret-step-words'], help: 'diy', helpWhy: '', dependsOn: [], output: '', checklist: [], cautions: [] }] };
    const { fetcher } = fakeFetch(() => answer(guide)), { deps: d, logs } = deps(fetcher);
    const r = await planHandler(d)(post('plan', guideForm({}, plan({ changes: [change({ existing: 'secret-existing-words', desired: 'secret-desired-words' })] }))));
    expect(r.status).toBe(200);
    const body = await r.json() as { ok: boolean; step: string; tasks: { title: string }[] };
    expect([body.ok, body.step, body.tasks[0]!.title]).toEqual([true, 'guide', 'Roll the secret-guide-title colour']);
    expect(logs).toEqual([{ event: 'room-ai-plan', data: { status: 200, ms: 0, step: 'guide', count: 1 } }]);
    const text = JSON.stringify(logs);
    for (const s of ['secret', CODE, KEYS.openai, 'c1']) expect(text).not.toContain(s);
  });
  it('a successful analyse call logs no base64 photo, change words, key or code', async () => {
    const { fetcher } = fakeFetch(() => answer({ changes: [{ kind: 'floor-tiles', target: 'floor', existing: 'secret-old', desired: 'secret-new', confidence: 'high' }], notes: [{ kind: 'fit', text: 'secret-note' }] }));
    const { deps: d, logs } = deps(fetcher);
    const r = await planHandler(d)(post('plan', analyseForm()));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, step: 'analyse', changes: [{ kind: 'floor-tiles', target: 'floor', existing: 'secret-old', desired: 'secret-new', confidence: 'high' }], notes: [{ kind: 'fit', text: 'secret-note' }] });
    expect(logs).toEqual([{ event: 'room-ai-plan', data: { status: 200, ms: 0, step: 'analyse', count: 1 } }]);
    const text = JSON.stringify(logs);
    for (const s of ['secret', CODE, KEYS.openai, b64(BEFORE).slice(0, 24), b64(AFTER).slice(0, 24)]) expect(text).not.toContain(s);
  });
  it('a failure logs only codes and counts, never the provider message', async () => {
    const { fetcher } = fakeFetch(() => jsonResponse({ error: { code: 'server_error', message: 'secret-provider-message' } }, 500)), { deps: d, logs } = deps(fetcher);
    await planHandler(d)(post('plan', guideForm()));
    expect(logs).toEqual([{ event: 'room-ai-plan', data: { status: 502, code: 'PROVIDER_FAILED', ms: 0, provider: 'server_error', providerStatus: 500, step: 'guide' } }]);
  });
});

describe('cleanGuide property', () => {
  const TEXTS = ['Cover the floor with old sheets', 'Use a wire brush to clean the wall', 'Connect the live wire to the switch', 'Replace the MCB', 'वायरिंग करें', 'दीवार साफ करें',
    'Primer ₹ 1,200', 'Wall putty 5 bags', 'Emulsion 20 litres', 'Apply two coats', 'Costs 500 rupees', '', '   ', 'x'.repeat(400)];
  const text = fc.oneof(fc.constantFrom(...TEXTS), fc.stringMatching(/^[a-z ]{0,30}$/));
  const IDS = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'nope'];
  const REFS = ['a', 'b', 'c', 'd', '', 't1', 't2'];
  const task = fc.record({
    ref: fc.constantFrom(...REFS), changeIds: fc.array(fc.constantFrom(...IDS), { maxLength: 4 }), general: fc.constantFrom<string | null>(null, ...GENERAL, 'party'),
    phase: fc.constantFrom<string>(...PHASES, 'Z'), title: text, why: text, where: text,
    materials: fc.array(fc.record({ name: text, purpose: text }), { maxLength: 12 }), tools: fc.array(text, { maxLength: 12 }), prep: fc.array(text, { maxLength: 12 }),
    steps: fc.array(text, { maxLength: 14 }), help: fc.constantFrom<string>(...HELPS, 'maybe'), helpWhy: text, dependsOn: fc.array(fc.constantFrom(...REFS, 'zz'), { maxLength: 4 }),
    output: text, checklist: fc.array(text, { maxLength: 4 }), cautions: fc.array(text, { maxLength: 4 }),
  });
  const changes = fc.array(fc.constantFrom(...CHANGE_KINDS), { minLength: 1, maxLength: 6 }).map(kinds => guideInput(kinds.map((kind, i) => ({ id: `c${i + 1}`, kind }))));

  it('never below HELP_FLOOR, never an unknown id, electrical always a step-less electrician card, no wiring steps, limits kept, and cleaning twice changes nothing', () => {
    fc.assert(fc.property(changes, fc.array(task, { maxLength: 30 }), (input, tasks) => {
      const kinds = new Map(input.changes.map(c => [c.id, c.kind]));
      const out = cleanGuide({ tasks }, input).tasks;
      expect(out.length).toBeLessThanOrEqual(24);
      const ids = out.map(t => t.id);
      expect(ids).toEqual(out.map((_, i) => `t${i + 1}`));
      for (const t of out) {
        expect(t.changeIds.every(id => kinds.has(id))).toBe(true);
        expect(new Set(t.changeIds).size).toBe(t.changeIds.length);
        expect(t.changeIds.length > 0 || t.general !== null).toBe(true);
        const linked = t.changeIds.map(id => kinds.get(id)!);
        for (const k of linked) expect(rank(t.help)).toBeGreaterThanOrEqual(rank(HELP_FLOOR[k]));
        expect(t.electrician).toBe(linked.includes('electrical'));
        if (t.electrician) expect([t.help, t.steps, t.materials, t.tools, t.prep]).toEqual(['pro-required', [], [], [], []]);
        expect(t.steps.length).toBeLessThanOrEqual(10);
        expect(t.materials.length).toBeLessThanOrEqual(10);
        for (const s of [...t.steps, ...t.tools, ...t.prep, ...t.checklist, ...t.cautions, ...t.materials.flatMap(m => [m.name, m.purpose])]) expect(mentionsWiring(s)).toBe(false);
        for (const d of t.dependsOn) { expect(ids).toContain(d); expect(d).not.toBe(t.id); }
      }
      const again = cleanGuide({ tasks: out.map(t => ({ ...t, ref: t.id })) }, input).tasks;
      const strip = (list: typeof out) => list.map(t => ({ ...t, wiringRemoved: null }));
      expect(strip(again)).toEqual(strip(out));
      expect(again.every(t => !t.wiringRemoved)).toBe(true);
    }), { numRuns: 300 });
  });
});

describe('regressions from the test review (builder fixes)', () => {
  const input = guideInput([{ id: 'c-paint', kind: 'paint' }, { id: 'c-elec', kind: 'electrical' }]);
  const base = { phase: 'C', why: '', where: '', materials: [], tools: [], prep: [], steps: [], help: 'diy', helpWhy: '', dependsOn: [], output: '', checklist: [], cautions: [], general: null };
  it('wiring in a title, why, where, helpWhy or output is emptied and flagged; the electrician card keeps no AI words', () => {
    const [paint, elec] = cleanGuide({ tasks: [
      { ...base, ref: 'p', changeIds: ['c-paint'], title: 'Rewire the room', why: 'New circuit for the lights', where: 'Near the MCB', helpWhy: 'Easy', output: 'Wiring done' },
      { ...base, ref: 'e', changeIds: ['c-elec'], title: 'Rewire the room', why: 'New points', output: 'Done', checklist: ['Lights work'], cautions: ['Switch off the main'] },
    ] }, input).tasks;
    expect(paint).toMatchObject({ title: '…', why: '', where: '', helpWhy: 'Easy', output: '', wiringRemoved: true, electrician: false });
    expect(elec).toMatchObject({ title: '…', why: '', where: '', output: '', checklist: [], cautions: [], electrician: true, wiringRemoved: false });
  });
  it('a wiring item dropped from tools or the checklist (not only steps) sets wiringRemoved', () => {
    const [onlyTool] = cleanGuide({ tasks: [{ ...base, ref: 'p', changeIds: ['c-paint'], title: 'Paint', tools: ['Roller', 'Wire stripper'] }] }, input).tasks;
    expect(onlyTool).toMatchObject({ tools: ['Roller'], wiringRemoved: true });
    const [clean] = cleanGuide({ tasks: [{ ...base, ref: 'p', changeIds: ['c-paint'], title: 'Paint', tools: ['Roller', 'Wire brush'] }] }, input).tasks;
    expect(clean).toMatchObject({ tools: ['Roller', 'Wire brush'], wiringRemoved: false });
  });
  it('a lang that is not en or hi is rejected, even a long one; a known list over 4000 characters is rejected', async () => {
    expect(await reason(analyseForm({ lang: 'hindi' }))).toBe('lang');
    expect(await reason(analyseForm({ known: JSON.stringify(new Array(200).fill({ kind: 'paint', target: 'wall' })) }))).toBe('known');
  });
});

describe('items kept as they are (Part 11: a kept wardrobe must not be replaced)', () => {
  it('keep is checked (known kinds and targets, at most 12) and named in the guide prompt; absent means none', async () => {
    const withKeep = await lead(guideForm({}, plan({ keep: [{ kind: 'wardrobe-finish', target: 'wardrobe', extra: 'x' }] })));
    if (withKeep.step !== 'guide') throw new Error('guide expected');
    expect(withKeep.input.keep).toEqual([{ kind: 'wardrobe-finish', target: 'wardrobe' }]);
    const text = (responsesBody(withKeep) as { input: { content: { text?: string }[] }[] }).input[0]!.content[0]!.text!;
    expect(text).toContain('The homeowner keeps these as they are; write no task that replaces, repaints or changes them: wardrobe-finish on wardrobe.');
    const none = await lead(guideForm());
    if (none.step !== 'guide') throw new Error('guide expected');
    expect(none.input.keep).toEqual([]);
    expect((responsesBody(none) as { input: { content: { text?: string }[] }[] }).input[0]!.content[0]!.text!).not.toContain('keeps these as they are');
    expect(await reason(guideForm({}, plan({ keep: [{ kind: 'roof', target: 'wall' }] })))).toBe('keep');
    expect(await reason(guideForm({}, plan({ keep: 'wardrobe' })))).toBe('keep');
    expect(await reason(guideForm({}, plan({ keep: new Array(13).fill({ kind: 'paint', target: 'wall' }) })))).toBe('keep');
  });
});
