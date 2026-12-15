import {RULES} from './model';
import type {Measure} from './model';
import type {PlanChange} from './changes';

/**
 * D109 measurements. Lengths are whole millimetres (AGENTS §4.2); areas are derived. The app never estimates a size
 * from the photo: a length is either not measured, measured by the customer, or checked by a professional. Feet-inch
 * is the default on screen (D109-5); metres are offered too. Owner choice D109-6: only areas are shown, never
 * material quantities.
 */
export type Unit='ft'|'m';
export type MeasureSource='customer'|'professional';
export interface Length {readonly mm:number;readonly source:MeasureSource}
/** The longest length accepted (30 m), so a typo like 1000 ft is refused instead of planned. */
export const MAX_MM=30_000;
export const MM_PER_FOOT=304.8,MM_PER_INCH=25.4;

/** Feet and inches → whole millimetres, or null when not a usable length (negative, empty, over 30 m, inches ≥ 12). */
export function fromFeetInches(feet:number,inches:number):number|null{
 if(!Number.isFinite(feet)||!Number.isFinite(inches)||feet<0||inches<0||inches>=12)return null;
 const mm=Math.round(feet*MM_PER_FOOT+inches*MM_PER_INCH);
 return mm>0&&mm<=MAX_MM?mm:null;
}
/** Metres → whole millimetres, or null. */
export function fromMetres(m:number):number|null{
 if(!Number.isFinite(m)||m<=0)return null;
 const mm=Math.round(m*1000);
 return mm>0&&mm<=MAX_MM?mm:null;
}
/** Millimetres → feet and whole inches (rounded to the nearest inch; 11.6 in becomes the next foot). */
export function toFeetInches(mm:number):{feet:number;inches:number}{
 const total=Math.round(mm/MM_PER_INCH);
 return {feet:Math.floor(total/12),inches:total%12};
}
export const toMetres=(mm:number):number=>Math.round(mm)/1000;
/** Area of a rectangle in mm² → square feet and square metres. */
export const sqFt=(mm2:number):number=>mm2/(MM_PER_FOOT*MM_PER_FOOT);
export const sqM=(mm2:number):number=>mm2/1e6;

export interface Room {readonly length:Length|null;readonly width:Length|null;readonly height:Length|null}
export const EMPTY_ROOM:Room={length:null,width:null,height:null};
/** Sizes for one change: the part being changed (wall run, cabinet front…) and, for furniture, the space it goes in. */
export interface ChangeSize {
 /** Wall: total width of the walls being changed. Front: width of the wardrobe / cabinet / door front. Item: the new piece's width. */
 readonly width:Length|null;
 /** Front: height of the front. Item: the new piece's depth. (Walls use the room height.) */
 readonly height:Length|null;
 /** Doors and windows inside a wall area, subtracted from it (mm², customer's own sizes). */
 readonly openings:readonly {readonly width:number;readonly height:number}[];
 /** Furniture: the free space it must fit in. */
 readonly spaceWidth:Length|null;
 readonly spaceDepth:Length|null;
}
export const EMPTY_SIZE:ChangeSize={width:null,height:null,openings:[],spaceWidth:null,spaceDepth:null};

export type AreaAnswer=
 |{readonly kind:'area';readonly mm2:number;readonly source:MeasureSource}
 |{readonly kind:'missing';readonly need:readonly ('room-length'|'room-width'|'room-height'|'width'|'height')[]}
 |{readonly kind:'none'};
/** The weaker of two sources: a professional's number mixed with the customer's counts as the customer's. */
const weaker=(...ls:Length[]):MeasureSource=>ls.every(l=>l.source==='professional')?'professional':'customer';
const openingsArea=(size:ChangeSize)=>size.openings.reduce((sum,o)=>sum+Math.max(0,o.width)*Math.max(0,o.height),0);

/** The area of a planned change from the customer's measurements, or what is still missing. */
export function changeArea(measure:Measure,room:Room,size:ChangeSize):AreaAnswer{
 const need:('room-length'|'room-width'|'room-height'|'width'|'height')[]=[];
 switch(measure){
  case 'floor-area':case 'ceiling-area':{
   if(!room.length)need.push('room-length');if(!room.width)need.push('room-width');
   if(need.length||!room.length||!room.width)return {kind:'missing',need};
   return {kind:'area',mm2:room.length.mm*room.width.mm,source:weaker(room.length,room.width)};
  }
  case 'wall-area':{
   if(!size.width)need.push('width');if(!room.height)need.push('room-height');
   if(need.length||!size.width||!room.height)return {kind:'missing',need};
   return {kind:'area',mm2:Math.max(0,size.width.mm*room.height.mm-openingsArea(size)),source:weaker(size.width,room.height)};
  }
  case 'front-area':{
   if(!size.width)need.push('width');if(!size.height)need.push('height');
   if(need.length||!size.width||!size.height)return {kind:'missing',need};
   return {kind:'area',mm2:size.width.mm*size.height.mm,source:weaker(size.width,size.height)};
  }
  default:return {kind:'none'};
 }
}
/** Wall work done on the ceiling (paint, wallpaper) is measured like the ceiling: room length × width. */
export const measureOf=(change:Pick<PlanChange,'kind'|'target'>):Measure=>{const m=RULES[change.kind].measure;return m==='wall-area'&&change.target==='ceiling'?'ceiling-area':m;};
export const areaOf=(change:Pick<PlanChange,'kind'|'target'>,room:Room,size:ChangeSize|undefined):AreaAnswer=>changeArea(measureOf(change),room,size??EMPTY_SIZE);

/** Furniture: does the new piece fit the free space? 'unknown' until all four sizes are measured. */
export function fits(size:ChangeSize):'fits'|'too-wide'|'too-deep'|'too-big'|'unknown'{
 if(!size.width||!size.height||!size.spaceWidth||!size.spaceDepth)return 'unknown';
 const wide=size.width.mm>size.spaceWidth.mm,deep=size.height.mm>size.spaceDepth.mm;
 return wide&&deep?'too-big':wide?'too-wide':deep?'too-deep':'fits';
}

const isLength=(v:unknown):v is Length=>!!v&&typeof v==='object'&&Number.isSafeInteger((v as Length).mm)&&(v as Length).mm>0&&(v as Length).mm<=MAX_MM
 &&((v as Length).source==='customer'||(v as Length).source==='professional');
export const isLengthOrNull=(v:unknown):v is Length|null=>v===null||isLength(v);
export const isRoom=(v:unknown):v is Room=>!!v&&typeof v==='object'&&isLengthOrNull((v as Room).length)&&isLengthOrNull((v as Room).width)&&isLengthOrNull((v as Room).height);
export const isChangeSize=(v:unknown):v is ChangeSize=>{
 if(!v||typeof v!=='object')return false;
 const s=v as ChangeSize;
 return isLengthOrNull(s.width)&&isLengthOrNull(s.height)&&isLengthOrNull(s.spaceWidth)&&isLengthOrNull(s.spaceDepth)&&Array.isArray(s.openings)&&s.openings.length<=10
  &&s.openings.every(o=>!!o&&typeof o==='object'&&Number.isSafeInteger(o.width)&&Number.isSafeInteger(o.height)&&o.width>0&&o.height>0&&o.width<=MAX_MM&&o.height<=MAX_MM);
};
