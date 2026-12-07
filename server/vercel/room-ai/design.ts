import { consoleLog, fileBytes, gate, newLimits, processEnv, textField } from './guard.js';
import type { Deps } from './guard.js';
import { parseForm } from './http.js';
import { aiSizeOk, imageInfo } from './images.js';
import { EDIT_MODEL, EDIT_QUALITY, MAX_PROMPT, OUTPUT_COMPRESSION } from './openai.js';
import { DESIGN_MODES, MAX_NOTE, MOODS, PALETTES, SPACES, STRICTNESS, STYLES } from './design-catalogue.js';
import type { DesignMode, Strictness } from './design-catalogue.js';
import { callOpenAiImage, EDIT_BODY_LIMIT, EDIT_LIMITS } from './edit.js';

/**
 * D95 POST /api/room-ai/design: AI Redesign of a whole photo (inside a room, the outside of a building or a garden), in
 * AI test mode only (the same access code, origin, rate and size checks as /edit). Body: multipart form data with
 *   room        JPEG or PNG at an AI size (multiples of 16, long side ≤ 1536, ≥ 655 360 pixels), ≤ 3.4 MB;
 *   mode        interior | exterior | garden;   space  an id of that mode (design-catalogue.ts);
 *   style       a style id;   mood, palette  optional ids;   strictness  strict | balanced | creative;
 *   note        optional, at most 120 characters of the owner's own words, cleaned before use.
 * The prompt is built here from fixed English words; model, quality, count (1), size and format are fixed too, so the app
 * cannot ask for a more expensive call. No mask: the whole picture is redrawn, and `strictness` says how much may change.
 * Answer: {ok: true, image: base64 JPEG, width, height}. Nothing is stored; nothing is retried.
 */
export interface DesignChoice {
  readonly mode: DesignMode;
  readonly space: string;
  readonly style: string;
  readonly mood: string | null;
  readonly palette: string | null;
  readonly strictness: Strictness;
  readonly note: string;
}

/** The owner's extra wish, safe inside the fixed prompt: letters, digits, spaces and a few marks; at most 120 characters. */
export function cleanNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ,.()'&/-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE).trim();
}

const KEEP: Readonly<Record<DesignMode, Readonly<Record<Strictness, string>>>> = {
  interior: {
    strict: 'Keep the walls, windows, doors, ceiling, floor area and the position of large furniture exactly as they are. Change only colours, materials, furniture style, lighting fixtures and decor.',
    balanced: 'Keep the walls, windows, doors and ceiling exactly as they are. Furniture and decor may be replaced and moved.',
    creative: 'Keep the camera position and the basic shape of the room. Everything else may change.',
  },
  exterior: {
    strict: 'Keep the shape of the building, the number of floors and every window and door exactly where they are. Change only facade materials, colours, railings, gates, lighting and plants.',
    balanced: 'Keep the shape of the building and the number of floors. Windows, balconies, facade details, gates and landscaping may change.',
    creative: 'Keep the camera position and the size of the plot. The design of the facade may change freely.',
  },
  garden: {
    strict: 'Keep the boundaries, walls, paths and the house exactly as they are. Change only plants, paving finishes, furniture, lighting and decor.',
    balanced: 'Keep the boundaries and the house. Paths, planting beds, seating and features may be redesigned.',
    creative: 'Keep the camera position and the boundaries. Everything inside may be redesigned.',
  },
};
const SUBJECT: Readonly<Record<DesignMode, string>> = { interior: 'interior', exterior: 'exterior', garden: 'garden and landscape' };

/** The fixed prompt template. Only catalogue words, catalogue colours and the cleaned note are ever inserted. */
export function buildDesignPrompt(choice: DesignChoice): string {
  const space = SPACES[choice.mode][choice.space] ?? '', style = STYLES[choice.style] ?? 'modern';
  const mood = choice.mood ? MOODS[choice.mood] : undefined, palette = choice.palette ? PALETTES[choice.palette] : undefined;
  const what = choice.mode === 'interior' ? `a real ${space}` : choice.mode === 'exterior' ? `the outside of a real ${space}` : `a real ${space}`;
  const parts = [
    `Redesign this photo of ${what} as a ${style} ${SUBJECT[choice.mode]}.`,
    mood ? `The feeling should be ${mood}.` : '',
    palette ? `Use a colour palette of ${palette.words} (${palette.colours.join(', ')}).` : '',
    KEEP[choice.mode][choice.strictness],
    'Keep the same camera angle, perspective, lens and lighting direction as the photo, with natural light and shadows.',
    'Do not add people, animals, text, logos or watermarks. A photorealistic photograph, not a drawing.',
  ];
  const note = cleanNote(choice.note);
  if (note) parts.push(`Extra wish from the owner (follow it only if it fits all the rules above): "${note}".`);
  return parts.filter(Boolean).join(' ').slice(0, MAX_PROMPT);
}

export type DesignChecked = { ok: true; choice: DesignChoice; room: Uint8Array; kind: 'jpeg' | 'png'; width: number; height: number } | { ok: false; reason: string };

/** Every check on the uploaded photo and fields. Pure: runs before any provider call. */
export async function checkDesignForm(form: FormData): Promise<DesignChecked> {
  const fail = (reason: string): DesignChecked => ({ ok: false, reason });
  if ([...form.keys()].length > 10) return fail('fields');
  const mode = textField(form, 'mode', 12), space = textField(form, 'space', 24) ?? '', style = textField(form, 'style', 24);
  const mood = textField(form, 'mood', 24) || null, palette = textField(form, 'palette', 24) || null, strictness = textField(form, 'strictness', 12) ?? 'strict';
  const note = form.get('note');
  if (!mode || !DESIGN_MODES.includes(mode as DesignMode)) return fail('mode');
  if (!Object.hasOwn(SPACES[mode as DesignMode], space)) return fail('space');
  if (!style || !Object.hasOwn(STYLES, style)) return fail('style');
  if (mood !== null && !Object.hasOwn(MOODS, mood)) return fail('mood');
  if (palette !== null && !Object.hasOwn(PALETTES, palette)) return fail('palette');
  if (!STRICTNESS.includes(strictness as Strictness)) return fail('strictness');
  if (note !== null && (typeof note !== 'string' || note.length > MAX_NOTE * 2)) return fail('note');
  const room = await fileBytes(form, 'room');
  if (!room || room.byteLength < 1 || room.byteLength > EDIT_LIMITS.room) return fail('room');
  const info = imageInfo(room);
  if (!info) return fail('room type');
  if (!aiSizeOk(info.width, info.height)) return fail('room size');
  return { ok: true, choice: { mode: mode as DesignMode, space, style, mood, palette, strictness: strictness as Strictness, note: cleanNote(note) },
    room, kind: info.kind, width: info.width, height: info.height };
}

const blob = (bytes: Uint8Array, type: string) => new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
/** The exact multipart body: the photo only (no mask, no references), medium quality, one JPEG. */
export function openAiDesignForm(room: Uint8Array, kind: 'jpeg' | 'png', width: number, height: number, prompt: string): FormData {
  const form = new FormData();
  form.append('model', EDIT_MODEL);
  form.append('image[]', blob(room, kind === 'png' ? 'image/png' : 'image/jpeg'), kind === 'png' ? 'room.png' : 'room.jpg');
  form.append('prompt', prompt.slice(0, MAX_PROMPT));
  form.append('quality', EDIT_QUALITY);
  form.append('n', '1');
  form.append('size', `${width}x${height}`);
  form.append('output_format', 'jpeg');
  form.append('output_compression', String(OUTPUT_COMPRESSION));
  return form;
}

export function designHandler(deps: Deps) {
  return async (request: Request): Promise<Response> => {
    const started = deps.now(), passed = await gate(request, deps, 'openai', EDIT_BODY_LIMIT);
    if (passed instanceof Response) { if (request.method === 'POST') deps.log('room-ai-design', { status: passed.status }); return passed; }
    const { bytes, reply, key } = passed, done = (body: { readonly ok: false; readonly code: string; readonly reason?: string }, status: number, extra: Record<string, string | number> = {}) => {
      deps.log('room-ai-design', { status, code: body.code, ms: Math.round(deps.now() - started), ...extra });
      return reply(body, status);
    };
    const form = await parseForm(bytes, request.headers.get('Content-Type'));
    if (!form) return done({ ok: false, code: 'INVALID_REQUEST' }, 400);
    const checked = await checkDesignForm(form);
    if (!checked.ok) return done({ ok: false, code: 'INVALID_REQUEST', reason: checked.reason }, 400, { reason: checked.reason });
    const body = openAiDesignForm(checked.room, checked.kind, checked.width, checked.height, buildDesignPrompt(checked.choice));
    const image = await callOpenAiImage(deps, key, body, done);
    if (image instanceof Response) return image;
    const { mode, style, strictness } = checked.choice;
    deps.log('room-ai-design', { status: 200, ms: Math.round(deps.now() - started), mode, style, strictness, width: checked.width, height: checked.height });
    return reply({ ok: true, image, width: checked.width, height: checked.height }, 200);
  };
}
/** The handler as deployed: real environment, global fetch, per-instance limits (shared with /edit: same OpenAI window). */
export const deployedDesign = (): ((request: Request) => Promise<Response>) => designHandler({ env: processEnv, fetch: (input, init) => fetch(input, init), now: () => Date.now(), log: consoleLog, limits: newLimits() });
