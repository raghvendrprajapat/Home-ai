import { consoleLog, fileBytes, gate, newLimits, processEnv, textField } from './guard.js';
import type { Deps } from './guard.js';
import { parseForm } from './http.js';
import { aiSizeOk, imageInfo } from './images.js';
import { EDIT_MODEL, EDIT_QUALITY, OUTPUT_COMPRESSION } from './openai.js';
import { cleanText, CUSTOM_STYLE, DESIGN_MODES, GARDEN_ELEMENTS, MAINTENANCE, MAX_CUSTOM, MAX_ELEMENTS, MIN_CUSTOM, MOODS, PALETTES, SPACES, STRICTNESS, STYLES } from './design-catalogue.js';
import type { DesignMode, Strictness } from './design-catalogue.js';
import { callOpenAiImage, EDIT_BODY_LIMIT, EDIT_LIMITS } from './edit.js';
import { buildEditPrompt, checkEditForm, EDIT_ACTIONS, openAiEditDesignForm } from './design-edit.js';
import type { EditAction } from './design-edit.js';

/**
 * D95 POST /api/room-ai/design: AI Redesign of a whole photo (inside a room, the outside of a building or a garden), in
 * AI test mode only (the same access code, origin, rate and size checks as /edit). Body: multipart form data with
 *   room        JPEG or PNG at an AI size (multiples of 16, long side ≤ 1536, ≥ 655 360 pixels), ≤ 3.4 MB;
 *   mode        interior | exterior | garden;   space  an id of that mode (optional for garden: its sub-type);
 *   style       a preset id, or "custom" with `custom` = the owner's own style words (3–300 characters, cleaned);
 *   mood, palette  optional ids;   strictness  strict | balanced | creative;
 *   elements    garden only: up to 6 element ids, comma-separated;   maintenance  garden only: low | medium | high.
 * The prompt is built here from fixed English words; model, quality, count (1), size and format are fixed too, so the app
 * cannot ask for a more expensive call. No mask: the whole picture is redrawn, and `strictness` says how much may change.
 * Answer: {ok: true, image: base64 JPEG, width, height}. Nothing is stored; nothing is retried.
 * D98: with `action` = replace | add | remove | recolour | declutter | furnish | lighting | refine, the request is one
 * edit of a design version instead (design-edit.ts); `action` absent or "design" is the design above.
 */
export interface DesignChoice {
  readonly mode: DesignMode;
  /** For garden: the optional sub-type, or ''. */
  readonly space: string;
  /** A preset id or CUSTOM_STYLE. */
  readonly style: string;
  /** The cleaned custom style words (only with CUSTOM_STYLE), else ''. */
  readonly custom: string;
  readonly mood: string | null;
  readonly palette: string | null;
  readonly strictness: Strictness;
  readonly elements: readonly string[];
  readonly maintenance: string | null;
}
export const DESIGN_MAX_PROMPT = 1600;

export { cleanText } from './design-catalogue.js';

const KEEP: Readonly<Record<DesignMode, Readonly<Record<Strictness, string>>>> = {
  interior: {
    strict: 'Keep the camera viewpoint, walls, windows, doors, the ceiling line and the position of large furniture exactly as they are. Change only colours, materials, furniture style, lighting fixtures and decor.',
    balanced: 'Keep the camera viewpoint, walls, windows, doors and the ceiling line exactly as they are. Furniture and decor may be replaced and moved.',
    creative: 'Keep only the camera viewpoint. Everything else may change.',
  },
  exterior: {
    strict: 'Keep the camera viewpoint, the shape of the building, the number of floors, the roof line and every window and door exactly where they are. Change only facade materials, colours, railings, gates, lighting and plants.',
    balanced: 'Keep the camera viewpoint, the shape of the building and the number of floors. Windows, balconies, facade details, gates and landscaping may change.',
    creative: 'Keep only the camera viewpoint. The design may change freely.',
  },
  garden: {
    strict: 'Keep the camera viewpoint, the boundaries, walls, paths and any building exactly as they are. Change only plants, paving finishes, furniture, lighting and decor.',
    balanced: 'Keep the camera viewpoint, the boundaries and any building. Paths, planting beds, seating and features may be redesigned.',
    creative: 'Keep only the camera viewpoint. Everything else may be redesigned.',
  },
};
const SUBJECT: Readonly<Record<DesignMode, string>> = { interior: 'an interior', exterior: 'an exterior', garden: 'a garden and landscape' };
const list = (items: readonly string[]) => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/** The fixed prompt template. Only catalogue words, catalogue colours and the cleaned custom style are ever inserted. */
export function buildDesignPrompt(choice: DesignChoice): string {
  const space = SPACES[choice.mode][choice.space] ?? '', mood = choice.mood ? MOODS[choice.mood] : undefined, palette = choice.palette ? PALETTES[choice.palette] : undefined;
  const what = choice.mode === 'interior' ? `a real ${space || 'room'}` : choice.mode === 'exterior' ? `the outside of a real ${space || 'building'}` : `a real ${space || 'garden'}`;
  const custom = choice.style === CUSTOM_STYLE ? cleanText(choice.custom) : '';
  const look = custom ? `as ${SUBJECT[choice.mode]} in the owner's own style, described as: "${custom}". Follow that description only where it fits the rules below.` : `as ${SUBJECT[choice.mode]} in the ${STYLES[choice.style] ?? 'modern'} style.`;
  const elements = choice.mode === 'garden' ? choice.elements.map(id => GARDEN_ELEMENTS[id]).filter((e): e is string => !!e).slice(0, MAX_ELEMENTS) : [];
  const care = choice.mode === 'garden' && choice.maintenance ? MAINTENANCE[choice.maintenance] : undefined;
  const parts = [
    `Redesign this photo of ${what} ${look}`,
    mood ? `The feeling should be ${mood}.` : '',
    palette ? `Use a colour palette of ${palette.words} (${palette.colours.join(', ')}).` : '',
    elements.length ? `Include ${list(elements)}.` : '',
    care ? `Make the garden ${care}.` : '',
    KEEP[choice.mode][choice.strictness],
    'Keep the same perspective, lens and lighting direction as the photo, with natural light and shadows.',
    'Do not add people, animals, text, logos or watermarks. A photorealistic photograph, not a drawing.',
  ];
  return parts.filter(Boolean).join(' ').slice(0, DESIGN_MAX_PROMPT);
}

export type DesignChecked = { ok: true; choice: DesignChoice; room: Uint8Array; kind: 'jpeg' | 'png'; width: number; height: number } | { ok: false; reason: string };

/** Every check on the uploaded photo and fields. Pure: runs before any provider call. */
export async function checkDesignForm(form: FormData): Promise<DesignChecked> {
  const fail = (reason: string): DesignChecked => ({ ok: false, reason });
  if ([...form.keys()].length > 12) return fail('fields');
  const mode = textField(form, 'mode', 12), space = textField(form, 'space', 24) ?? '', style = textField(form, 'style', 24);
  const mood = textField(form, 'mood', 24) || null, palette = textField(form, 'palette', 24) || null, strictness = textField(form, 'strictness', 12) ?? 'strict';
  const elementsRaw = textField(form, 'elements', 200) ?? '', maintenance = textField(form, 'maintenance', 12) || null, customRaw = form.get('custom');
  if (!mode || !DESIGN_MODES.includes(mode as DesignMode)) return fail('mode');
  if (!(mode === 'garden' && space === '') && !Object.hasOwn(SPACES[mode as DesignMode], space)) return fail('space');
  if (!style || !(style === CUSTOM_STYLE || Object.hasOwn(STYLES, style))) return fail('style');
  let custom = '';
  if (style === CUSTOM_STYLE) {
    if (typeof customRaw !== 'string' || customRaw.length > MAX_CUSTOM * 2) return fail('custom');
    custom = cleanText(customRaw);
    if (custom.length < MIN_CUSTOM) return fail('custom');
  } else if (customRaw !== null) return fail('custom');
  if (mood !== null && !Object.hasOwn(MOODS, mood)) return fail('mood');
  if (palette !== null && !Object.hasOwn(PALETTES, palette)) return fail('palette');
  if (!STRICTNESS.includes(strictness as Strictness)) return fail('strictness');
  const elements = elementsRaw ? elementsRaw.split(',') : [];
  if (elements.length > MAX_ELEMENTS || new Set(elements).size !== elements.length || elements.some(e => !Object.hasOwn(GARDEN_ELEMENTS, e))) return fail('elements');
  if (mode !== 'garden' && (elements.length > 0 || maintenance !== null)) return fail('elements');
  if (maintenance !== null && !Object.hasOwn(MAINTENANCE, maintenance)) return fail('maintenance');
  const room = await fileBytes(form, 'room');
  if (!room || room.byteLength < 1 || room.byteLength > EDIT_LIMITS.room) return fail('room');
  const info = imageInfo(room);
  if (!info) return fail('room type');
  if (!aiSizeOk(info.width, info.height)) return fail('room size');
  return { ok: true, choice: { mode: mode as DesignMode, space, style, custom, mood, palette, strictness: strictness as Strictness, elements, maintenance },
    room, kind: info.kind, width: info.width, height: info.height };
}

const blob = (bytes: Uint8Array, type: string) => new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
/** The exact multipart body: the photo only (no mask, no references), medium quality, one JPEG. */
export function openAiDesignForm(room: Uint8Array, kind: 'jpeg' | 'png', width: number, height: number, prompt: string): FormData {
  const form = new FormData();
  form.append('model', EDIT_MODEL);
  form.append('image[]', blob(room, kind === 'png' ? 'image/png' : 'image/jpeg'), kind === 'png' ? 'room.png' : 'room.jpg');
  form.append('prompt', prompt.slice(0, DESIGN_MAX_PROMPT));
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
    const action = form.get('action');
    if (action !== null && action !== 'design') {
      if (typeof action !== 'string' || !EDIT_ACTIONS.includes(action as EditAction)) return done({ ok: false, code: 'INVALID_REQUEST', reason: 'action' }, 400, { reason: 'action' });
      const edit = await checkEditForm(form, action as EditAction);
      if (!edit.ok) return done({ ok: false, code: 'INVALID_REQUEST', reason: edit.reason }, 400, { reason: edit.reason, action });
      const editImage = await callOpenAiImage(deps, key, openAiEditDesignForm(edit, buildEditPrompt(edit.choice)), done);
      if (editImage instanceof Response) return editImage;
      deps.log('room-ai-design', { status: 200, ms: Math.round(deps.now() - started), action, masked: edit.mask ? 1 : 0, width: edit.width, height: edit.height });
      return reply({ ok: true, image: editImage, width: edit.width, height: edit.height }, 200);
    }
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
