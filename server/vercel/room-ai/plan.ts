import { consoleLog, fileBytes, gate, newLimits, processEnv, textField } from './guard.js';
import type { Deps } from './guard.js';
import { bytesToBase64, fetchWithTimeout, isTimeout, parseForm, readJson } from './http.js';
import { imageInfo } from './images.js';
import { mapOpenAiError } from './openai.js';
import { ANALYSE_SCHEMA, analysePrompt, CHANGE_KINDS, CONFIDENCE, GENERAL, GUIDE_SCHEMA, guidePrompt, HELP_FLOOR, HELPS, INSPIRATION_SCHEMA, inspirationPrompt,
  LIMITS, NOTE_KINDS, PHASES, PLAN_MODEL, TARGETS, TIERS } from './plan-schema.js';
import type { ChangeKind, GuideChange, GuideInput, Help, KnownChange, Lang, Target } from './plan-schema.js';

/**
 * D109 POST /api/room-ai/plan: the text answers of "Make this design a reality", in AI test mode only (the same access
 * code, origin, rate and size checks as the other /api/room-ai calls, with its own burst window). Multipart form data:
 *   step = analyse      before, after: JPEG (long side ≤ 1536, each ≤ 1.6 MB); known: JSON [{kind, target}] (≤ 20); lang
 *   step = inspiration  photo: JPEG (same limits); lang
 *   step = guide        plan: JSON {changes:[{id, kind, target, existing, desired, areaSqFt, level}], keep:[{kind, target}], roomFt, tier}; lang
 * The prompts and the answer format are fixed here; model and token limit are fixed too. Every answer is checked and
 * cleaned before it is returned (enums, lengths, counts, no prices, no quantities, no wiring steps, help never below
 * the safety table, tasks only for the given change ids). Nothing is stored (store: false); nothing is retried.
 * Logs hold only codes, counts and timings: never photos, change words or guide text.
 */
export const RESPONSES_URL = 'https://api.openai.com/v1/responses';
export const PLAN_BODY_LIMIT = 3_600_000, PLAN_IMAGE_LIMIT = 1_600_000, PLAN_IMAGE_EDGE = 1536, PLAN_TIMEOUT_MS = 100_000;
export const MAX_OUTPUT_TOKENS: Readonly<Record<Step, number>> = { analyse: 2500, inspiration: 600, guide: 9000 };
export type Step = 'analyse' | 'inspiration' | 'guide';
const STEPS: readonly Step[] = ['analyse', 'inspiration', 'guide'];
const ID = /^[A-Za-z0-9_-]{1,40}$/;

/** Plain single-line text: no control characters, no markup brackets, single spaces, at most `max` characters. */
export function cleanPlanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFC').replace(/\p{Cc}/gu, ' ').replace(/[<>{}[\]`\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}
/** Prices are never shown (no verified price data): any money amount is cut out of AI text. */
const PRICE = /(₹|\brs\.?|\binr\b|रु\.?|रुपये|रुपए)\s*[\d,.]+(\s*(\/-|lakh|lakhs|crore|k|हज़ार|हजार|लाख))?|[\d,.]+\s*(rupees?|रुपये|रुपए|\/-)/giu;
/** Quantities are never shown (D109-6: area only): amounts with a buying unit are cut out of material names and purposes. */
const QUANTITY = /\b\d+([.,]\d+)?\s*(litres?|liters?|ltrs?|l|kg|kgs|g|bags?|boxes?|cartons?|rolls?|pieces?|pcs|nos|sheets?|cans?|buckets?|tins?|packets?|sq\.?\s?ft|square\s+feet|sqft|sq\.?\s?m|square\s+met(er|re)s?|running\s+feet|rft|meters?|metres?|feet|ft)\b|\d+([.,]\d+)?\s*(लीटर|किलो|बैग|डिब्बे|डिब्बा|रोल|पीस|शीट|वर्ग\s*फुट|फुट|मीटर)/giu;
/** Wiring work is never explained (D109-4); a sentence that mentions it is removed. A wire brush is a painting tool. */
const WIRING = /\b(wir(e|es|ing)|rewir\w*|cables?|circuits?|mcb|rccb|elcb|fuses?|junction\s+box|conduits?|earthing|live\s+(wire|line)|neutral\s+wire|distribution\s+board|switch\s*board\s+wiring|electrical\s+connection)\b|वायरिंग|तार\s*(जोड़|जोड)|सर्किट|फ्यूज़?|एमसीबी|बिजली\s*का\s*कनेक्शन/iu;
const SAFE_WIRE = /\b(wire\s+brush(es)?|wire\s+wool|wire\s+mesh|chicken\s+wire)\b/giu;
export const mentionsWiring = (text: string): boolean => WIRING.test(text.replace(SAFE_WIRE, ' '));
// Clean first (so markup or control characters cannot split a price and join it again afterwards), then cut, then clean.
const tidy = (text: string, max: number) => cleanPlanText(cleanPlanText(text, 4 * max).replace(PRICE, ' '), max);
const tidyMaterial = (text: string, max: number) => cleanPlanText(cleanPlanText(text, 4 * max).replace(PRICE, ' ').replace(QUANTITY, ' '), max);
const texts = (raw: unknown, items: number, max: number, keep: (s: string) => boolean = () => true): string[] =>
  Array.isArray(raw) ? raw.map(x => tidy(String(typeof x === 'string' ? x : ''), max)).filter(s => s && keep(s)).slice(0, items) : [];
const isOne = <T extends string>(values: readonly T[], v: unknown): v is T => typeof v === 'string' && (values as readonly string[]).includes(v);
const order = (a: Help, b: Help): Help => HELPS.indexOf(a) >= HELPS.indexOf(b) ? a : b;

export type Lead = { ok: true; step: 'analyse'; lang: Lang; before: Uint8Array; after: Uint8Array; known: KnownChange[] }
  | { ok: true; step: 'inspiration'; lang: Lang; photo: Uint8Array }
  | { ok: true; step: 'guide'; lang: Lang; input: GuideInput }
  | { ok: false; reason: string };

async function jpeg(form: FormData, name: string): Promise<Uint8Array | null> {
  const bytes = await fileBytes(form, name), info = bytes ? imageInfo(bytes) : null;
  return bytes && info && info.kind === 'jpeg' && bytes.byteLength <= PLAN_IMAGE_LIMIT && Math.max(info.width, info.height) <= PLAN_IMAGE_EDGE ? bytes : null;
}
const parse = (raw: string | null): unknown => { try { return raw === null ? undefined : JSON.parse(raw) as unknown; } catch { return undefined; } };
const length = (v: unknown): number | null | undefined => v === null ? null : typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 100 ? Math.round(v * 10) / 10 : undefined;

/** Every check on the request. Pure: runs before any provider call. */
export async function checkPlanForm(form: FormData): Promise<Lead> {
  const fail = (reason: string): Lead => ({ ok: false, reason });
  if ([...form.keys()].length > 6) return fail('fields');
  const step = textField(form, 'step', 12), lang = form.has('lang') ? textField(form, 'lang', 4) : 'en';
  if (!isOne(STEPS, step)) return fail('step');
  if (lang !== 'en' && lang !== 'hi') return fail('lang');
  if (step === 'inspiration') { const photo = await jpeg(form, 'photo'); return photo ? { ok: true, step, lang, photo } : fail('photo'); }
  if (step === 'analyse') {
    const before = await jpeg(form, 'before'), after = await jpeg(form, 'after');
    if (!before) return fail('before');
    if (!after) return fail('after');
    const known = form.has('known') ? parse(textField(form, 'known', 4000)) : [];
    if (!Array.isArray(known) || known.length > 20 || !known.every(k => !!k && typeof k === 'object' && isOne(CHANGE_KINDS, k.kind) && isOne(TARGETS, k.target))) return fail('known');
    return { ok: true, step, lang, before, after, known: (known as KnownChange[]).map(k => ({ kind: k.kind, target: k.target })) };
  }
  const plan = parse(textField(form, 'plan', 16_000));
  if (!plan || typeof plan !== 'object') return fail('plan');
  const p = plan as { changes?: unknown; keep?: unknown; roomFt?: unknown; tier?: unknown };
  if (!isOne(TIERS, p.tier)) return fail('tier');
  const room = p.roomFt as { length?: unknown; width?: unknown; height?: unknown } | null;
  if (!room || typeof room !== 'object') return fail('room');
  const roomFt = { length: length(room.length), width: length(room.width), height: length(room.height) };
  if (roomFt.length === undefined || roomFt.width === undefined || roomFt.height === undefined) return fail('room');
  if (!Array.isArray(p.changes) || p.changes.length < 1 || p.changes.length > LIMITS.changes) return fail('changes');
  const changes: GuideChange[] = [];
  for (const c of p.changes as Record<string, unknown>[]) {
    if (!c || typeof c !== 'object' || typeof c.id !== 'string' || !ID.test(c.id) || !isOne(CHANGE_KINDS, c.kind) || !isOne(TARGETS, c.target)) return fail('changes');
    const area = c.areaSqFt === null ? null : typeof c.areaSqFt === 'number' && Number.isFinite(c.areaSqFt) && c.areaSqFt >= 0 && c.areaSqFt <= 20_000 ? Math.round(c.areaSqFt) : undefined;
    if (area === undefined) return fail('changes');
    changes.push({ id: c.id, kind: c.kind, target: c.target, existing: tidy(String(c.existing ?? ''), LIMITS.short), desired: tidy(String(c.desired ?? ''), LIMITS.short), areaSqFt: area, level: tidy(String(c.level ?? ''), 40) });
  }
  if (new Set(changes.map(c => c.id)).size !== changes.length) return fail('changes');
  const keep = p.keep === undefined ? [] : p.keep;
  if (!Array.isArray(keep) || keep.length > LIMITS.changes || !keep.every(k => !!k && typeof k === 'object' && isOne(CHANGE_KINDS, k.kind) && isOne(TARGETS, k.target))) return fail('keep');
  return { ok: true, step, lang, input: { changes, keep: (keep as KnownChange[]).map(k => ({ kind: k.kind, target: k.target })), roomFt: roomFt as GuideInput['roomFt'], tier: p.tier, lang } };
}

/** The exact JSON body sent to the Responses API. */
export function responsesBody(lead: Exclude<Lead, { ok: false }>): Record<string, unknown> {
  const image = (bytes: Uint8Array) => ({ type: 'input_image', image_url: `data:image/jpeg;base64,${bytesToBase64(bytes)}`, detail: 'high' });
  const [name, schema, content] = lead.step === 'analyse' ? ['room_changes', ANALYSE_SCHEMA, [{ type: 'input_text', text: analysePrompt(lead.known, lead.lang) }, image(lead.before), image(lead.after)]]
    : lead.step === 'inspiration' ? ['inspiration', INSPIRATION_SCHEMA, [{ type: 'input_text', text: inspirationPrompt(lead.lang) }, image(lead.photo)]]
      : ['renovation_guide', GUIDE_SCHEMA, [{ type: 'input_text', text: guidePrompt(lead.input) }]];
  return { model: PLAN_MODEL, input: [{ role: 'user', content }], text: { format: { type: 'json_schema', name, schema, strict: true } }, max_output_tokens: MAX_OUTPUT_TOKENS[lead.step], store: false };
}

/** The JSON text of a completed answer, 'refused', or null when the answer is incomplete or not understood. */
export function answerText(answer: unknown): string | 'refused' | null {
  if (!answer || typeof answer !== 'object') return null;
  const a = answer as { status?: unknown; output?: unknown };
  if (!Array.isArray(a.output)) return null;
  const parts = a.output.flatMap(o => o && typeof o === 'object' && Array.isArray((o as { content?: unknown }).content) ? (o as { content: unknown[] }).content : []);
  if (parts.some(p => !!p && typeof p === 'object' && (p as { type?: unknown }).type === 'refusal')) return 'refused';
  if (a.status !== 'completed') return null;
  const text = parts.find(p => !!p && typeof p === 'object' && (p as { type?: unknown }).type === 'output_text') as { text?: unknown } | undefined;
  return typeof text?.text === 'string' ? text.text : null;
}

export function cleanAnalysis(raw: unknown, known: readonly KnownChange[]) {
  const r = raw && typeof raw === 'object' ? raw as { changes?: unknown; notes?: unknown } : {};
  const seen = new Set(known.map(k => `${k.kind}|${k.target}`));
  const changes = (Array.isArray(r.changes) ? r.changes : []).flatMap(c => {
    if (!c || typeof c !== 'object' || !isOne(CHANGE_KINDS, c.kind) || !isOne(TARGETS, c.target) || !isOne(CONFIDENCE, c.confidence)) return [];
    const key = `${c.kind}|${c.target}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ kind: c.kind as ChangeKind, target: c.target as Target, existing: tidy(String(c.existing ?? ''), LIMITS.short), desired: tidy(String(c.desired ?? ''), LIMITS.short), confidence: c.confidence as typeof CONFIDENCE[number] }];
  }).slice(0, LIMITS.changes);
  const notes = (Array.isArray(r.notes) ? r.notes : []).flatMap(n => {
    if (!n || typeof n !== 'object' || !isOne(NOTE_KINDS, n.kind)) return [];
    const text = tidy(String(n.text ?? ''), LIMITS.text);
    return text && !mentionsWiring(text) ? [{ kind: n.kind as typeof NOTE_KINDS[number], text }] : [];
  }).slice(0, LIMITS.notes);
  return { changes, notes };
}

export function cleanInspiration(raw: unknown) {
  const r = raw && typeof raw === 'object' ? raw as { colours?: unknown; materials?: unknown; style?: unknown } : {};
  const colours = [...new Set((Array.isArray(r.colours) ? r.colours : []).map(c => typeof c === 'string' ? c.trim().toLowerCase() : '').filter(c => /^#[0-9a-f]{6}$/.test(c)))].slice(0, LIMITS.colours);
  return { colours, materials: texts(r.materials, LIMITS.materials, LIMITS.short, s => !mentionsWiring(s)).map(s => tidyMaterial(s, LIMITS.short)).filter(Boolean), style: tidy(String(r.style ?? ''), 200) };
}

/**
 * The server's safety pass on a guide: tasks only for the given change ids (or a general task), help never below
 * HELP_FLOOR, an electrical change only as an electrician card without steps, wiring sentences removed, no prices,
 * no quantities, every length and count cut to the limits, refs renamed to t1… and links to unknown refs dropped.
 */
export function cleanGuide(raw: unknown, input: GuideInput) {
  const r = raw && typeof raw === 'object' ? raw as { tasks?: unknown } : {};
  const kinds = new Map(input.changes.map(c => [c.id, c.kind]));
  const kept = (Array.isArray(r.tasks) ? r.tasks : []).flatMap((t: Record<string, unknown>) => {
    if (!t || typeof t !== 'object' || !isOne(PHASES, t.phase)) return [];
    const ids = [...new Set((Array.isArray(t.changeIds) ? t.changeIds : []).filter((id): id is string => typeof id === 'string' && kinds.has(id)))].slice(0, LIMITS.changes);
    const general = isOne(GENERAL, t.general) ? t.general : null;
    if (!ids.length && !general) return [];
    const linked = ids.map(id => kinds.get(id)!), electrician = linked.includes('electrical');
    const floor = linked.reduce<Help>((h, k) => order(h, HELP_FLOOR[k]), 'diy'), help = electrician ? 'pro-required' : order(isOne(HELPS, t.help) ? t.help : 'pro-recommended', floor);
    const noWire = (s: string) => !mentionsWiring(s);
    const materials = electrician ? [] : (Array.isArray(t.materials) ? t.materials : []).flatMap(m => {
      if (!m || typeof m !== 'object') return [];
      const name = tidyMaterial(String((m as { name?: unknown }).name ?? ''), LIMITS.title), purpose = tidyMaterial(String((m as { purpose?: unknown }).purpose ?? ''), LIMITS.text);
      return name && noWire(name) && noWire(purpose) ? [{ name, purpose }] : [];
    }).slice(0, LIMITS.list);
    const tools = electrician ? [] : texts(t.tools, LIMITS.list, LIMITS.short, noWire), prep = electrician ? [] : texts(t.prep, LIMITS.list, LIMITS.text, noWire);
    const steps = electrician ? [] : texts(t.steps, 50, LIMITS.text).filter(noWire).slice(0, LIMITS.steps);
    // Free-text fields that mention wiring are emptied; the electrician card keeps no AI words at all (the app shows its own).
    let removed = false;
    const field = (raw: unknown, max: number) => { const text = tidy(String(raw ?? ''), max); if (electrician) return ''; if (mentionsWiring(text)) { removed = true; return ''; } return text; };
    const count = (raw: unknown) => Array.isArray(raw) ? raw.filter(x => typeof x === 'string' && mentionsWiring(tidy(x, LIMITS.text))).length : 0;
    if (!electrician && [t.steps, t.tools, t.prep, t.checklist, t.cautions].some(list => count(list) > 0)) removed = true;
    if (!electrician && Array.isArray(t.materials) && t.materials.some(m => !!m && typeof m === 'object' && (mentionsWiring(tidy(String((m as { name?: unknown }).name ?? ''), LIMITS.title)) || mentionsWiring(tidy(String((m as { purpose?: unknown }).purpose ?? ''), LIMITS.text))))) removed = true;
    const title = field(t.title, LIMITS.title), why = field(t.why, LIMITS.text), where = field(t.where, LIMITS.text), helpWhy = field(t.helpWhy, LIMITS.text), output = field(t.output, LIMITS.text);
    return [{ ref: typeof t.ref === 'string' ? t.ref.slice(0, 20) : '', changeIds: ids, general, phase: t.phase, title: title || '…',
      why, where, materials, tools, prep, steps, help, helpWhy, dependsOn: Array.isArray(t.dependsOn) ? t.dependsOn.filter((d): d is string => typeof d === 'string').slice(0, LIMITS.tasks) : [],
      output, checklist: electrician ? [] : texts(t.checklist, LIMITS.list, LIMITS.text, noWire), cautions: electrician ? [] : texts(t.cautions, LIMITS.list, LIMITS.text, noWire),
      electrician, wiringRemoved: !electrician && removed }];
  }).slice(0, LIMITS.tasks);
  const ids = new Map<string, string>();
  kept.forEach((t, i) => { if (t.ref && !ids.has(t.ref)) ids.set(t.ref, `t${i + 1}`); });
  const tasks = kept.map((t, i) => {
    const { changeIds, general, phase, title, why, where, materials, tools, prep, steps, help, helpWhy, output, checklist, cautions, electrician, wiringRemoved } = t;
    return { id: `t${i + 1}`, changeIds, general, phase, title, why, where, materials, tools, prep, steps, help, helpWhy, output, checklist, cautions, electrician, wiringRemoved, dependsOn: [...new Set(t.dependsOn.map(d => ids.get(d)).filter((d): d is string => !!d && d !== `t${i + 1}`))] };
  });
  return { tasks };
}

export function planHandler(deps: Deps) {
  return async (request: Request): Promise<Response> => {
    const started = deps.now(), passed = await gate(request, deps, 'plan', PLAN_BODY_LIMIT);
    if (passed instanceof Response) { if (request.method === 'POST') deps.log('room-ai-plan', { status: passed.status }); return passed; }
    const { bytes, reply, key } = passed, done = (body: { readonly ok: false; readonly code: string; readonly reason?: string }, status: number, extra: Record<string, string | number> = {}) => {
      deps.log('room-ai-plan', { status, code: body.code, ms: Math.round(deps.now() - started), ...extra });
      return reply(body, status);
    };
    const form = await parseForm(bytes, request.headers.get('Content-Type'));
    if (!form) return done({ ok: false, code: 'INVALID_REQUEST' }, 400);
    const lead = await checkPlanForm(form);
    if (!lead.ok) return done({ ok: false, code: 'INVALID_REQUEST', reason: lead.reason }, 400, { reason: lead.reason });
    let response: Response;
    try { response = await fetchWithTimeout(deps.fetch, RESPONSES_URL, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(responsesBody(lead)) }, PLAN_TIMEOUT_MS); }
    catch (error) { return isTimeout(error) ? done({ ok: false, code: 'TIMEOUT' }, 504, { step: lead.step }) : done({ ok: false, code: 'PROVIDER_FAILED' }, 502, { provider: 'unreachable', step: lead.step }); }
    const answer = await readJson(response, 2_000_000);
    if (!response.ok) { const mapped = mapOpenAiError(response.status, answer); return done({ ok: false, code: mapped.code }, mapped.status, { provider: mapped.providerCode, providerStatus: response.status, step: lead.step }); }
    const text = answerText(answer);
    if (text === 'refused') return done({ ok: false, code: 'BLOCKED' }, 422, { step: lead.step });
    let parsed: unknown;
    try { parsed = text === null ? null : JSON.parse(text) as unknown; } catch { parsed = null; }
    if (!parsed || typeof parsed !== 'object') return done({ ok: false, code: 'PROVIDER_FAILED' }, 502, { provider: 'no answer', step: lead.step });
    const result = lead.step === 'analyse' ? cleanAnalysis(parsed, lead.known) : lead.step === 'inspiration' ? cleanInspiration(parsed) : cleanGuide(parsed, lead.input);
    const count = 'tasks' in result ? result.tasks.length : 'changes' in result ? result.changes.length : result.colours.length;
    deps.log('room-ai-plan', { status: 200, ms: Math.round(deps.now() - started), step: lead.step, count });
    return reply({ ok: true, step: lead.step, ...result }, 200);
  };
}
/** The handler as deployed: real environment, global fetch, per-instance limits. */
export const deployedPlan = (): ((request: Request) => Promise<Response>) => planHandler({ env: processEnv, fetch: (input, init) => fetch(input, init), now: () => Date.now(), log: consoleLog, limits: newLimits() });
