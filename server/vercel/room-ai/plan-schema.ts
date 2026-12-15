/**
 * D109 "Make this design a reality": the fixed lists, JSON schemas and prompts for the text answers the planner asks
 * OpenAI for. Everything the app may send is checked against these lists; the prompts are fixed English sentences with
 * only checked values inserted. The app keeps its own copy of the safety table (apps/web/src/visualizer/reality/model.ts)
 * and checks every answer again; this server copy is the first line of defence. Keep both tables in step.
 *
 * Facts used (developers.openai.com, fetched 2026-12-15): POST /v1/responses takes `model`, `input` (a user message
 * whose content holds {type: "input_text", text} and {type: "input_image", image_url: "data:image/jpeg;base64,…",
 * detail}), `text.format` = {type: "json_schema", name, schema, strict: true}, `max_output_tokens` and `store`. Strict
 * schemas need `additionalProperties: false` on every object, every property listed in `required` (null for optional
 * values) and an object at the root. The answer's `output[].content[]` holds `output_text` items (the JSON text) or a
 * `refusal` item; `status` is "completed" when the answer is whole.
 */
export const PLAN_MODEL = 'gpt-6.2-sol';
export const CHANGE_KINDS = ['paint', 'wallpaper', 'wall-tiles', 'floor-tiles', 'marble-look', 'wood-flooring', 'laminate', 'wardrobe-finish', 'cabinet-finish',
  'ceiling', 'lighting-decor', 'electrical', 'furniture', 'decor', 'other'] as const;
export type ChangeKind = typeof CHANGE_KINDS[number];
export const TARGETS = ['wall', 'floor', 'ceiling', 'wardrobe', 'cabinet', 'door', 'furniture', 'other'] as const;
export type Target = typeof TARGETS[number];
export const HELPS = ['diy', 'pro-recommended', 'pro-required'] as const;
export type Help = typeof HELPS[number];
export const PHASES = ['A', 'B', 'C', 'D'] as const;
export type Phase = typeof PHASES[number];
export const GENERAL = ['measure', 'finalise', 'protect', 'prepare', 'clean', 'inspect'] as const;
export type General = typeof GENERAL[number];
export const NOTE_KINDS = ['fit', 'door', 'ceiling', 'pattern', 'carpentry', 'surface', 'other'] as const;
export const CONFIDENCE = ['high', 'medium', 'low'] as const;
export const TIERS = ['budget', 'balanced', 'premium'] as const;
/** The lowest help level per kind of work (the app's RULES table says the same). */
export const HELP_FLOOR: Readonly<Record<ChangeKind, Help>> = {
  'paint': 'diy', 'wallpaper': 'diy', 'wall-tiles': 'pro-recommended', 'floor-tiles': 'pro-recommended', 'marble-look': 'pro-recommended',
  'wood-flooring': 'pro-recommended', 'laminate': 'pro-recommended', 'wardrobe-finish': 'pro-recommended', 'cabinet-finish': 'pro-recommended',
  'ceiling': 'pro-required', 'lighting-decor': 'diy', 'electrical': 'pro-required', 'furniture': 'pro-recommended', 'decor': 'diy', 'other': 'pro-recommended',
};
export const LIMITS = { changes: 12, notes: 8, tasks: 24, list: 10, steps: 10, text: 300, title: 100, short: 80, colours: 6, materials: 6 } as const;

// Only the most basic schema words are used (type, properties, required, additionalProperties, enum, items, anyOf):
// lengths and counts are not put in the schema but enforced here after the answer arrives (plan.ts cuts and drops).
const str = () => ({ type: 'string' });
const strings = () => ({ type: 'array', items: { type: 'string' } });
const object = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, properties, required: Object.keys(properties) });
const list = (items: unknown) => ({ type: 'array', items });
const oneOf = (values: readonly string[]) => ({ type: 'string', enum: [...values] });

export const ANALYSE_SCHEMA = object({
  changes: list(object({ kind: oneOf(CHANGE_KINDS), target: oneOf(TARGETS), existing: str(), desired: str(), confidence: oneOf(CONFIDENCE) })),
  notes: list(object({ kind: oneOf(NOTE_KINDS), text: str() })),
});
export const INSPIRATION_SCHEMA = object({
  colours: strings(),
  materials: strings(),
  style: str(),
});
export const GUIDE_SCHEMA = object({
  tasks: list(object({
    ref: str(), changeIds: strings(), general: { anyOf: [oneOf(GENERAL), { type: 'null' }] }, phase: oneOf(PHASES),
    title: str(), why: str(), where: str(),
    materials: list(object({ name: str(), purpose: str() })),
    tools: strings(), prep: strings(), steps: strings(), help: oneOf(HELPS), helpWhy: str(),
    dependsOn: strings(), output: str(), checklist: strings(), cautions: strings(),
  })),
});

export type Lang = 'en' | 'hi';
const LANGUAGE: Readonly<Record<Lang, string>> = { en: 'Write every text in simple English.', hi: 'Write every text in simple Hindi (Devanagari script); keep material names that Indian shops use in English.' };
const SAFE = 'Never give prices, costs, quantities, brand names or shop names. Never give instructions for electrical wiring, switches, sockets, fittings that need wiring, gas, plumbing or removing walls.';
const KIND_WORDS = 'Kinds: paint, wallpaper, wall-tiles, floor-tiles, marble-look (tiles or stone that look like marble), wood-flooring, laminate, wardrobe-finish, cabinet-finish, ceiling (false ceiling or ceiling design), lighting-decor (plug-in lamps only), electrical (anything that needs new wiring, switches, sockets or wired lights), furniture, decor, other.';

export interface KnownChange { readonly kind: ChangeKind; readonly target: Target }
/** The prompt for comparing the room photo (first image) with the approved design (second image). */
export function analysePrompt(known: readonly KnownChange[], lang: Lang): string {
  const already = known.length ? `The homeowner already listed these changes; do not list them again: ${known.map(k => `${k.kind} on ${k.target}`).join('; ')}.` : '';
  return [
    'You help an Indian homeowner turn an approved room design into reality.',
    'The first image is a photo of the room now. The second image is the approved design made from that photo.',
    'List the visible differences the homeowner would have to make so the real room looks like the design: surfaces, finishes, ceiling, lights, furniture and decor.',
    'Only list what you can see in both images; when you are unsure, use confidence "low". Do not invent hidden work.',
    already, KIND_WORDS,
    'For each change give the kind, the surface or item (target), what is there now and what the design shows, each in a few words.',
    'In notes, mention only real practical concerns you can see: furniture that may not fit, door or drawer clearance, low ceiling height, a pattern that looks too large or small, carpentry needed, or a wall or floor surface that looks damaged or uneven.',
    SAFE, LANGUAGE[lang],
  ].filter(Boolean).join(' ');
}
export function inspirationPrompt(lang: Lang): string {
  return ['This is an inspiration photo an Indian homeowner likes.', 'Name up to six main colours as lowercase #rrggbb hex codes, up to six main materials or finishes, and the style in one short sentence.', SAFE, LANGUAGE[lang]].join(' ');
}
export interface GuideChange {
  readonly id: string; readonly kind: ChangeKind; readonly target: Target; readonly existing: string; readonly desired: string;
  /** Area in square feet, rounded, or null when not measured. */
  readonly areaSqFt: number | null;
  /** The material level chosen, in a few fixed words, or ''. */
  readonly level: string;
}
export interface GuideInput { readonly changes: readonly GuideChange[]; readonly keep: readonly KnownChange[]; readonly roomFt: { readonly length: number | null; readonly width: number | null; readonly height: number | null }; readonly tier: typeof TIERS[number]; readonly lang: Lang }
/** The prompt for the step-by-step guide. The change list is inserted as checked JSON (ids, enums, cleaned words, numbers). */
export function guidePrompt(input: GuideInput): string {
  const room = input.roomFt, size = [room.length, room.width, room.height].every(v => v === null) ? 'The room was not measured.'
    : `Room size in feet: length ${room.length ?? 'not measured'}, width ${room.width ?? 'not measured'}, height ${room.height ?? 'not measured'}.`;
  return [
    'Write a step-by-step renovation guide that turns this real Indian room into its approved design. Write it for this room only.',
    `The confirmed changes (JSON): ${JSON.stringify(input.changes)}.`,
    input.keep.length ? `The homeowner keeps these as they are; write no task that replaces, repaints or changes them: ${input.keep.map(k => `${k.kind} on ${k.target}`).join('; ')}.` : '',
    size, `Budget level: ${input.tier}.`,
    'Order the work in phases: A = plan, measure, finalise materials, buy and protect the room; B = remove old finishes, repair and prepare surfaces, ceiling work and the electrician; C = install floors, tiles, paint, wallpaper and carpentry; D = finish, clean, place furniture and decor, inspect.',
    'Usual order: protect the room, remove and repair, ceiling and electrician, flooring and wall tiles, then paint, then carpentry finishes, then furniture and decor, then clean and inspect.',
    'Every task must name the ids of the changes it makes in changeIds. A task that belongs to no change must set general to one of measure, finalise, protect, prepare, clean, inspect; otherwise general is null.',
    'ref is a short unique name for the task (t1, t2, …); dependsOn lists the refs of tasks that must be finished first.',
    'help: diy = a careful homeowner can do it; pro-recommended = a skilled worker gives a much better result; pro-required = only a trained professional. Ceiling work and anything electrical is always pro-required; tiles, flooring and carpentry are at least pro-recommended.',
    'For a change of kind electrical write exactly one task that only says to call a licensed electrician, with empty materials, tools, prep and steps.',
    'For materials give names and their purpose only, never quantities. Steps are short and practical. Checklist items say how to check the task is done right. Cautions name safety points (ladders, dust, sharp edges, fumes, drying time).',
    SAFE, LANGUAGE[input.lang],
  ].filter(Boolean).join(' ');
}
