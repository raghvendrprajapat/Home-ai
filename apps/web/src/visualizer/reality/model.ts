import type {Target} from '../layers';

/**
 * D109 "Make This Design a Reality": the fixed rule table. The AI may describe a change and write the steps, but these
 * rules are the app's own and always win: the least help a kind of work needs, what must be measured, whether it is
 * structural or technical, its phase, and its default priority. Plain data, no imports besides types.
 */
export type ChangeKind='paint'|'wallpaper'|'wall-tiles'|'floor-tiles'|'marble-look'|'wood-flooring'|'laminate'|'wardrobe-finish'|'cabinet-finish'
 |'furniture'|'ceiling'|'lighting-decor'|'electrical'|'decor'|'other';
export const CHANGE_KINDS:readonly ChangeKind[]=['paint','wallpaper','wall-tiles','floor-tiles','marble-look','wood-flooring','laminate','wardrobe-finish',
 'cabinet-finish','furniture','ceiling','lighting-decor','electrical','decor','other'];
/** Least to most help. */
export type Help='diy'|'pro-recommended'|'pro-required';
export const HELPS:readonly Help[]=['diy','pro-recommended','pro-required'];
/** What has to be measured before the work can be planned. */
export type Measure='wall-area'|'floor-area'|'ceiling-area'|'front-area'|'item-size'|'none';
/** A: planning and preparation, B: site work, C: surface work, D: finishing. */
export type Phase='A'|'B'|'C'|'D';
export const PHASES:readonly Phase[]=['A','B','C','D'];
export type Priority='essential'|'optional'|'cosmetic';
export const PRIORITIES:readonly Priority[]=['essential','optional','cosmetic'];
export interface Rule {
 readonly help:Help;
 readonly measure:Measure;
 /** Structural or technical work: needs a professional's check (and sometimes the building's approval). */
 readonly structural:boolean;
 readonly phase:Phase;
 /** Tie-break inside a phase when the guide gives no dependency: wet and heavy work first, finishes last. */
 readonly rank:number;
 readonly priority:Priority;
 /** The area type this kind usually goes with (used when the customer adds a change). */
 readonly target:Target;
}
export const RULES:Readonly<Record<ChangeKind,Rule>>={
 'electrical':{help:'pro-required',measure:'none',structural:true,phase:'B',rank:0,priority:'essential',target:'other'},
 'ceiling':{help:'pro-required',measure:'ceiling-area',structural:true,phase:'B',rank:1,priority:'optional',target:'ceiling'},
 'wall-tiles':{help:'pro-recommended',measure:'wall-area',structural:false,phase:'C',rank:2,priority:'essential',target:'wall'},
 'floor-tiles':{help:'pro-recommended',measure:'floor-area',structural:false,phase:'C',rank:3,priority:'essential',target:'floor'},
 'marble-look':{help:'pro-recommended',measure:'floor-area',structural:false,phase:'C',rank:3,priority:'essential',target:'floor'},
 'wood-flooring':{help:'pro-recommended',measure:'floor-area',structural:false,phase:'C',rank:3,priority:'essential',target:'floor'},
 'paint':{help:'diy',measure:'wall-area',structural:false,phase:'C',rank:4,priority:'essential',target:'wall'},
 'wallpaper':{help:'diy',measure:'wall-area',structural:false,phase:'C',rank:5,priority:'optional',target:'wall'},
 'laminate':{help:'pro-recommended',measure:'front-area',structural:false,phase:'C',rank:6,priority:'optional',target:'door'},
 'wardrobe-finish':{help:'pro-recommended',measure:'front-area',structural:false,phase:'C',rank:6,priority:'optional',target:'wardrobe'},
 'cabinet-finish':{help:'pro-recommended',measure:'front-area',structural:false,phase:'C',rank:6,priority:'optional',target:'cabinet'},
 'other':{help:'pro-recommended',measure:'none',structural:false,phase:'C',rank:7,priority:'optional',target:'other'},
 'furniture':{help:'pro-recommended',measure:'item-size',structural:false,phase:'D',rank:8,priority:'optional',target:'furniture'},
 'lighting-decor':{help:'diy',measure:'none',structural:false,phase:'D',rank:9,priority:'cosmetic',target:'other'},
 'decor':{help:'diy',measure:'none',structural:false,phase:'D',rank:9,priority:'cosmetic',target:'wall'},
};
/** The greater of two help levels. */
export const maxHelp=(a:Help,b:Help):Help=>HELPS.indexOf(a)>=HELPS.indexOf(b)?a:b;
export const isChangeKind=(v:unknown):v is ChangeKind=>CHANGE_KINDS.includes(v as ChangeKind);
export const isHelp=(v:unknown):v is Help=>HELPS.includes(v as Help);
export const isPhase=(v:unknown):v is Phase=>PHASES.includes(v as Phase);
export const isPriority=(v:unknown):v is Priority=>PRIORITIES.includes(v as Priority);
