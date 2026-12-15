/**
 * D109 Room Visualizer layers: a design can hold several changes, one on top of the other ("walls, then the floor").
 * Each change is recorded here, so the "Make This Design a Reality" planner knows exactly what the customer changed
 * (which part of the room, which material) instead of guessing from pixels. Plain data, no imports, so the session
 * store and the planner can both use it.
 */
export type Target='wall'|'floor'|'ceiling'|'wardrobe'|'cabinet'|'door'|'furniture'|'other';
export const TARGETS:readonly Target[]=['wall','floor','ceiling','wardrobe','cabinet','door','furniture','other'];
export type LayerKind='paint'|'pattern'|'picture';
/** One change of a design, as the customer made it in the Visualizer. */
export interface LayerChange {
 readonly target:Target;
 readonly kind:LayerKind;
 /** The app's material id (`m_paint_blue`, `m_tile_vitrified`…), 'custom' for a typed colour, 'upload' for the customer's own photo. */
 readonly material:string;
 /** #rrggbb for paint, else null. */
 readonly colour:string|null;
 /** Short English name (what the AI preview was told); the screen shows the material's own name in the chosen language. */
 readonly label:string;
 /** True when this change was made by an AI preview, false for the on-phone preview. */
 readonly ai:boolean;
}
/** At most this many changes in one design (each step keeps one full-size image in memory). */
export const MAX_LAYERS=6,MAX_LAYER_LABEL=40;

/** The AI preview knows only wall, floor or "something else". */
export function aiSurface(target:Target):'wall'|'floor'|'other'{return target==='wall'||target==='floor'?target:'other';}

const MATERIAL=/^(m_[a-z0-9_]{1,40}|custom|upload)$/;
/** True for a change record as the Visualizer writes it (anything else in a stored session is refused). */
export function isLayerChange(v:unknown):v is LayerChange{
 if(!v||typeof v!=='object')return false;
 const c=v as Record<string,unknown>;
 return TARGETS.includes(c.target as Target)&&(c.kind==='paint'||c.kind==='pattern'||c.kind==='picture')
  &&typeof c.material==='string'&&MATERIAL.test(c.material)&&(c.colour===null||typeof c.colour==='string'&&/^#[0-9a-f]{6}$/.test(c.colour))
  &&typeof c.label==='string'&&c.label.length<=MAX_LAYER_LABEL&&typeof c.ai==='boolean';
}
export function isLayerList(v:unknown):v is readonly LayerChange[]{return Array.isArray(v)&&v.length<=MAX_LAYERS&&v.every(isLayerChange);}
/** A label that fits a record: single-spaced, at most 40 characters. */
export const layerLabel=(raw:string):string=>raw.replace(/\s+/g,' ').trim().slice(0,MAX_LAYER_LABEL).trim();
