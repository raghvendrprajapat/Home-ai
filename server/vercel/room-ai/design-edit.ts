import { fileBytes, textField } from './guard.js';
import { aiSizeOk, imageInfo } from './images.js';
import { EDIT_MODEL, EDIT_QUALITY, OUTPUT_COMPRESSION } from './openai.js';
import { cleanText, STYLES } from './design-catalogue.js';
import { EDIT_LIMITS } from './edit.js';

/**
 * D98 AI Redesign editing (MASTER §3.4), through the same POST /api/room-ai/design with `action` set: one paid OpenAI
 * image edit per request, on one version of a design. Region tools send a mask (an alpha PNG of exactly the picture's
 * size, transparent = change) and the picture as PNG (OpenAI: image and mask in the same format); whole-picture tools
 * send a JPEG and no mask. Every word in the prompt comes from the fixed lists below; the only free text (a typed item,
 * 3–200 characters, and a Refine instruction, 3–300) is cleaned and quoted. The app composites region results inside
 * its own mask, so nothing outside the marked area changes.
 */
export type EditAction = 'replace' | 'add' | 'remove' | 'recolour' | 'declutter' | 'furnish' | 'lighting' | 'refine';
export const EDIT_ACTIONS: readonly EditAction[] = ['replace', 'add', 'remove', 'recolour', 'declutter', 'furnish', 'lighting', 'refine'];
/** Tools that need a marked area; Refine may have one. */
export const MASK_ACTIONS: readonly EditAction[] = ['replace', 'add', 'remove', 'recolour'];
export const ITEMS: Readonly<Record<string, string>> = {
  sofa: 'a sofa', armchair: 'an armchair', bed: 'a bed', wardrobe: 'a wardrobe', 'dining-table': 'a dining table', 'coffee-table': 'a coffee table',
  chair: 'a chair', desk: 'a desk', 'tv-unit': 'a TV unit', bookshelf: 'a bookshelf', rug: 'a rug', curtains: 'curtains', 'pendant-lamp': 'a pendant lamp',
  'floor-lamp': 'a floor lamp', plant: 'a plant in a pot', 'wall-art': 'framed wall art',
};
export const MATERIALS: Readonly<Record<string, string>> = { leather: 'leather', fabric: 'fabric', velvet: 'velvet', linen: 'linen', wood: 'wood', rattan: 'rattan', metal: 'metal', glass: 'glass' };
export const FINISHES: Readonly<Record<string, string>> = {
  matte: 'smooth matte paint', textured: 'textured paint', lime: 'lime plaster', wallpaper: 'a patterned wallpaper',
};
export const DECLUTTER: Readonly<Record<string, string>> = {
  light: 'Tidy the space: remove small loose items, clutter, cables and mess. Keep all furniture, fixtures and decor that belong.',
  full: 'Remove all loose and movable items, clutter and small furniture, leaving the fixed and large furniture and the built-in fittings.',
};
export const DENSITY: Readonly<Record<string, string>> = { minimal: 'with only a few essential pieces', standard: 'with a normal amount of furniture and decor', full: 'fully, with furniture, rugs, lighting, plants and decor' };
export const LIGHTING: Readonly<Record<string, string>> = {
  daylight: 'bright natural daylight', golden: 'warm, low golden-hour sunlight', evening: 'a warm evening with the lamps on', night: 'a cool night with soft artificial light',
};
export const MIN_TEXT = 3, MAX_ITEM_TEXT = 200, MAX_REFINE = 300, MIN_COVER = 0.002, MAX_REMOVE_COVER = 0.6;
export const EDIT_MAX_PROMPT = 1200;
export interface EditChoice {
  readonly action: EditAction;
  readonly item: string | null; readonly itemText: string; readonly material: string | null; readonly colour: string | null;
  readonly finish: string | null; readonly keepLighting: boolean; readonly level: string | null; readonly density: string | null;
  readonly lighting: string | null; readonly text: string; readonly style: string | null; readonly masked: boolean;
}
const KEEP_OUTSIDE = 'Keep everything outside the masked area exactly as it is.';
const NO_PEOPLE = 'Do not add people, animals, text, logos or watermarks. A photorealistic photograph, not a drawing.';
const SAME_VIEW = 'Keep the camera viewpoint, perspective and lens exactly as they are.';
const thing = (c: EditChoice) => {
  const base = c.item ? ITEMS[c.item]! : `"${c.itemText}"`, material = c.material ? ` made of ${MATERIALS[c.material]}` : '', colour = c.colour ? ` in the colour ${c.colour}` : '';
  return `${base}${material}${colour}`;
};
/** The fixed prompt for one edit. */
export function buildEditPrompt(c: EditChoice): string {
  const parts: string[] = [];
  switch (c.action) {
    case 'replace': parts.push(`Inside the masked area, replace what is there with ${thing(c)}.`, 'Match the perspective, scale, light and shadows of the photo.', KEEP_OUTSIDE); break;
    case 'add': parts.push(`Add ${thing(c)} in the empty masked area, placed naturally on the floor or wall where it fits.`, 'Match the perspective, scale, light and shadows of the photo.', KEEP_OUTSIDE); break;
    case 'remove': parts.push('Remove everything inside the masked area and fill it with what would naturally be behind it, matching the surrounding floor, walls, textures, perspective and light.', 'Do not add any new object.', KEEP_OUTSIDE); break;
    case 'recolour':
      parts.push(c.colour ? `Repaint the surfaces inside the masked area in the colour ${c.colour}.` : `Change the surface finish inside the masked area to ${FINISHES[c.finish!]}.`,
        c.keepLighting ? 'Keep the existing light, shadows, reflections and texture.' : 'The light and reflections may adapt to the new surface.', KEEP_OUTSIDE);
      break;
    case 'declutter': parts.push(DECLUTTER[c.level!]!, 'Keep the walls, windows, doors, floor and ceiling exactly as they are.', SAME_VIEW); break;
    case 'furnish': parts.push(`Furnish this space ${DENSITY[c.density!]}${c.style ? `, in the ${STYLES[c.style]} style` : ''}.`, 'Keep the architecture exactly as it is: walls, windows, doors, floor and ceiling.', SAME_VIEW); break;
    case 'lighting': parts.push(`Change only the lighting to ${LIGHTING[c.lighting!]}.`, 'Keep every object, colour, material and position the same.', SAME_VIEW); break;
    case 'refine': parts.push(`Refine this picture following the owner's instruction: "${c.text}". Follow it only where it fits the rules below.`, c.masked ? `Change only the masked area. ${KEEP_OUTSIDE}` : 'Keep anything the instruction does not mention.', SAME_VIEW); break;
  }
  parts.push(NO_PEOPLE);
  return parts.join(' ').slice(0, EDIT_MAX_PROMPT);
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (bytes: Uint8Array) => { let c = 0xffffffff; for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/**
 * The share of transparent pixels (alpha 0 = change) in an alpha mask PNG written the way the app writes it: 8-bit
 * RGBA, not interlaced, filter type 0 on every row, every chunk checksum right. Anything else gives null (refused), so
 * only our own simple masks pass and the check never has to undo PNG row filters.
 */
export async function maskCoverage(bytes: Uint8Array): Promise<number | null> {
  try {
    if (bytes.length < 45) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 8, width = 0, height = 0, total = 0;
    const idat: Uint8Array[] = [];
    while (at + 12 <= bytes.length) {
      const length = view.getUint32(at), type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
      if (at + 12 + length > bytes.length || crc32(bytes.subarray(at + 4, at + 8 + length)) !== view.getUint32(at + 8 + length)) return null;
      const data = bytes.subarray(at + 8, at + 8 + length);
      if (type === 'IHDR') { width = view.getUint32(at + 8); height = view.getUint32(at + 12); if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) return null; }
      else if (type === 'IDAT') { idat.push(data); total += length; }
      else if (type === 'IEND') break;
      at += 12 + length;
    }
    if (width < 1 || height < 1 || width * height > 8_294_400 || !idat.length) return null;
    const joined = new Uint8Array(total); let o = 0; for (const d of idat) { joined.set(d, o); o += d.length; }
    const stream = new Blob([joined as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate'));
    const raw = new Uint8Array(await new Response(stream).arrayBuffer()), row = width * 4 + 1;
    if (raw.length !== row * height) return null;
    let clear = 0;
    for (let y = 0; y < height; y++) {
      if (raw[y * row] !== 0) return null;
      for (let x = 0; x < width; x++) if (raw[y * row + 1 + x * 4 + 3] === 0) clear++;
    }
    return clear / (width * height);
  } catch { return null; }
}

export type EditChecked = { ok: true; choice: EditChoice; room: Uint8Array; kind: 'jpeg' | 'png'; mask: Uint8Array | null; width: number; height: number } | { ok: false; reason: string };
const HEX = /^#[0-9a-f]{6}$/;
/** An id from `list`: null when the field is absent, false when it is present but not in the list. */
const pickId = (form: FormData, name: string, list: Readonly<Record<string, string>>): string | null | false => {
  const raw = form.get(name);
  if (raw === null) return null;
  return typeof raw === 'string' && Object.hasOwn(list, raw) ? raw : false;
};
/** Every check on an edit request. Pure: runs before any provider call. */
export async function checkEditForm(form: FormData, action: EditAction): Promise<EditChecked> {
  const fail = (reason: string): EditChecked => ({ ok: false, reason });
  if ([...form.keys()].length > 12) return fail('fields');
  const item = pickId(form, 'item', ITEMS), material = pickId(form, 'material', MATERIALS), finish = pickId(form, 'finish', FINISHES), level = pickId(form, 'level', DECLUTTER);
  const density = pickId(form, 'density', DENSITY), lighting = pickId(form, 'lighting', LIGHTING), style = pickId(form, 'style', STYLES);
  if (item === false || material === false || finish === false || level === false || density === false || lighting === false || style === false) return fail('choice');
  const colourRaw = textField(form, 'colour', 7), colour = colourRaw ? colourRaw.toLowerCase() : null;
  if (form.get('colour') !== null && (!colour || !HEX.test(colour))) return fail('colour');
  const itemRaw = form.get('itemText'), textRaw = form.get('text');
  if (itemRaw !== null && (typeof itemRaw !== 'string' || itemRaw.length > MAX_ITEM_TEXT * 2)) return fail('itemText');
  if (textRaw !== null && (typeof textRaw !== 'string' || textRaw.length > MAX_REFINE * 2)) return fail('text');
  const itemText = typeof itemRaw === 'string' ? cleanText(itemRaw, MAX_ITEM_TEXT) : '', text = typeof textRaw === 'string' ? cleanText(textRaw, MAX_REFINE) : '';
  const keepRaw = form.get('keepLighting');
  if (keepRaw !== null && keepRaw !== '0' && keepRaw !== '1') return fail('keepLighting');
  // Each tool takes exactly its own fields.
  const has = { item: item !== null || itemRaw !== null, material: material !== null, colour: colour !== null, finish: finish !== null, keep: keepRaw !== null,
    level: level !== null, density: density !== null, lighting: lighting !== null, text: textRaw !== null, style: style !== null };
  const allowed: Record<EditAction, readonly (keyof typeof has)[]> = {
    replace: ['item', 'material', 'colour'], add: ['item', 'material', 'colour'], remove: [], recolour: ['colour', 'finish', 'keep'],
    declutter: ['level'], furnish: ['density', 'style'], lighting: ['lighting'], refine: ['text'],
  };
  for (const [name, present] of Object.entries(has)) if (present && !allowed[action].includes(name as keyof typeof has)) return fail(name);
  if (action === 'replace' || action === 'add') {
    if ((item !== null) === (itemRaw !== null)) return fail('item');
    if (itemRaw !== null && itemText.length < MIN_TEXT) return fail('itemText');
  }
  if (action === 'recolour' && (colour !== null) === (finish !== null)) return fail('recolour');
  if (action === 'declutter' && level === null) return fail('level');
  if (action === 'furnish' && density === null) return fail('density');
  if (action === 'lighting' && lighting === null) return fail('lighting');
  if (action === 'refine' && text.length < MIN_TEXT) return fail('text');
  const room = await fileBytes(form, 'room'), mask = await fileBytes(form, 'mask');
  if (!room || room.byteLength < 1 || room.byteLength > EDIT_LIMITS.room) return fail('room');
  const info = imageInfo(room);
  if (!info) return fail('room type');
  if (!aiSizeOk(info.width, info.height)) return fail('room size');
  const needsMask = MASK_ACTIONS.includes(action), mayMask = needsMask || action === 'refine';
  if (needsMask && !mask) return fail('mask');
  if (mask && !mayMask) return fail('mask');
  if (mask) {
    if (mask.byteLength > EDIT_LIMITS.mask || info.kind !== 'png') return fail('mask');
    const maskInfo = imageInfo(mask);
    if (!maskInfo || maskInfo.kind !== 'png' || !maskInfo.alpha || maskInfo.width !== info.width || maskInfo.height !== info.height) return fail('mask type');
    const cover = await maskCoverage(mask);
    if (cover === null) return fail('mask type');
    if (cover < MIN_COVER || action === 'remove' && cover > MAX_REMOVE_COVER) return fail('mask cover');
  } else if (info.kind !== 'jpeg') return fail('room type');
  return {
    ok: true, room, kind: info.kind, mask, width: info.width, height: info.height,
    choice: { action, item, itemText: item ? '' : itemText, material, colour, finish, keepLighting: keepRaw !== '0', level, density, lighting, text, style, masked: !!mask },
  };
}

const blob = (bytes: Uint8Array, type: string) => new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
/** The exact multipart body: the picture, the mask when there is one, medium quality, one JPEG. */
export function openAiEditDesignForm(c: Extract<EditChecked, { ok: true }>, prompt: string): FormData {
  const form = new FormData();
  form.append('model', EDIT_MODEL);
  form.append('image[]', blob(c.room, c.kind === 'png' ? 'image/png' : 'image/jpeg'), c.kind === 'png' ? 'room.png' : 'room.jpg');
  if (c.mask) form.append('mask', blob(c.mask, 'image/png'), 'mask.png');
  form.append('prompt', prompt.slice(0, EDIT_MAX_PROMPT));
  form.append('quality', EDIT_QUALITY);
  form.append('n', '1');
  form.append('size', `${c.width}x${c.height}`);
  form.append('output_format', 'jpeg');
  form.append('output_compression', String(OUTPUT_COMPRESSION));
  return form;
}
