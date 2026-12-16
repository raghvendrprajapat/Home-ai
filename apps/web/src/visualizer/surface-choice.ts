import type {Target} from './layers';
import {MAX_PATTERN_PX,MIN_PATTERN_PX} from './surface-engine';

/**
 * D111 (owner, 2026-12-15, "A+B"): what the area is (wall, floor, ceiling…) is chosen on the Area step, and it changes
 * the picture: tiles and sunmica are drawn at a real size for that surface, worked out from the area's real width.
 *
 * Scale: the marked area is `basisPx` wide on the photo (the 4-corner plane's width when corners were tapped, else the
 * width of the brushed area) and `areaMm` wide in the room. One repeat of the material (one tile for an uploaded tile
 * photo; the finish's own repeat for an app finish) is `repeatMm`. So one repeat is basisPx × repeatMm / areaMm pixels.
 * Without corners the photo's perspective is ignored, so the size is only right across the middle of the area.
 */
export type Mode='paint'|'pattern'|'picture';
export const FT_MM=304.8;
/** The material type a surface starts on (the person can switch). */
export const SURFACE_MODE:Readonly<Record<Target,Mode>>={wall:'paint',floor:'pattern',ceiling:'paint',wardrobe:'pattern',cabinet:'pattern',door:'pattern',furniture:'pattern',other:'paint'};
/** The width assumed for the area until the person enters the real one (feet): a guess, and the screen says so. */
export const ASSUMED_WIDTH_FT:Readonly<Record<Target,number>>={wall:10,floor:10,ceiling:10,wardrobe:6,cabinet:8,door:3,furniture:5,other:8};
/** Width of one tile in an uploaded tile / sunmica photo (feet) the person can pick, and the one each surface starts on. */
export const TILE_WIDTHS_FT=[1,1.5,2,4] as const;
export type TileWidthFt=(typeof TILE_WIDTHS_FT)[number];
export const DEFAULT_TILE_FT:Readonly<Record<Target,TileWidthFt>>={wall:1,floor:2,ceiling:2,wardrobe:4,cabinet:4,door:4,furniture:4,other:2};
/** Surfaces where tiles look flat without the 4 corners (the photo looks along them), so the app suggests the corners. */
export const NEEDS_CORNERS:ReadonlySet<Target>=new Set(['floor','ceiling']);

/** One repeat's width on the photo, clamped to what the engine draws; null when a size is missing or not positive. */
export function repeatPx(basisPx:number,areaMm:number,repeatMm:number):{px:number;clamped:boolean}|null{
 if(!(basisPx>0&&areaMm>0&&repeatMm>0)||![basisPx,areaMm,repeatMm].every(Number.isFinite))return null;
 const raw=basisPx*repeatMm/areaMm,px=Math.min(MAX_PATTERN_PX,Math.max(MIN_PATTERN_PX,raw));
 return {px,clamped:px!==raw};
}
/** A typed width in feet: a number above 0 and at most 200 ft (decimal point or comma), else null. */
export function parseFeet(text:string):number|null{
 const t=text.trim().replace(',','.');
 if(!/^\d{1,3}(\.\d{1,2})?$/.test(t))return null;
 const ft=Number(t);return ft>0&&ft<=200?ft:null;
}
/** "2 ft (610 mm)" style label parts: feet to one decimal (no trailing .0) and whole millimetres. */
export function sizeWords(mm:number):{ft:string;mm:number}{
 const ft=Math.round(mm/FT_MM*10)/10;
 return {ft:Number.isInteger(ft)?String(ft):ft.toFixed(1),mm:Math.round(mm)};
}
