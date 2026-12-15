import type {Pixels} from '../visualizer/photo-prep';

/**
 * D101 HR07 (R4): the photos of a Home repair check are prepared on the device before anything else happens. Pure
 * rules live here (sizes, quality steps, checks, blur and dark scores, duplicate hash, an EXIF check on the bytes);
 * the browser parts (decode, canvas, encode) are in `photo-pipeline.ts`.
 */
export const MAX_PHOTOS=3,LONG_EDGE=1568,MAX_BYTES=900*1024,MIN_SHORT_SIDE=320,MAX_ASPECT=4;
/** JPEG quality starts at 0.85 and steps down by 0.1 to a floor of 0.6 (R4). */
export const QUALITY_LADDER:readonly number[]=[.85,.75,.65,.6];
/** If even the floor quality is over the limit, the long edge shrinks by these factors and the ladder runs again. */
export const SHRINK_STEPS:readonly number[]=[1,.85,.72,.61];
/** Hint thresholds are our choice and are not tuned on real photos yet (docs/decisions/home-repair.md). */
export const BLUR_MIN_VARIANCE=50,DARK_MAX_LUMINANCE=50,SCORE_EDGE=256;
export type PhotoProblem='type'|'size'|'small'|'wide'|'decode';
export type PhotoHint='blurry'|'dark';

/** The size to draw at: long edge at most 1568, same shape, never enlarged. Whole pixels, at least 1. */
export function resizePlan(width:number,height:number,longEdge=LONG_EDGE):{w:number;h:number}{
 if(!(width>0&&height>0)||!Number.isFinite(width)||!Number.isFinite(height))throw new Error('photo-size');
 const scale=Math.min(1,longEdge/Math.max(width,height));
 return {w:Math.max(1,Math.round(width*scale)),h:Math.max(1,Math.round(height*scale))};
}
/** R4 rejections for a decoded photo: short side under 320 px, or wider than 4 : 1 either way. */
export function shapeProblem(width:number,height:number):'small'|'wide'|null{
 if(Math.min(width,height)<MIN_SHORT_SIDE)return 'small';
 return Math.max(width,height)/Math.min(width,height)>MAX_ASPECT?'wide':null;
}
/** Image files we accept: JPEG, PNG, WebP, and HEIC/HEIF (kept only when the browser can decode them). */
export function acceptedType(type:string):boolean{return /^image\/(jpeg|png|webp|heic|heif)$/i.test(type);}

/** Mean brightness 0–255 (Rec. 601 weights) of an RGBA picture. */
export function darkScore(p:Pixels):number{
 const n=p.width*p.height;if(!n)return 0;
 let sum=0;for(let i=0;i<n;i++){const o=i*4;sum+=.299*p.data[o]!+.587*p.data[o+1]!+.114*p.data[o+2]!;}
 return sum/n;
}
/** A grey copy with the long edge at most `edge` px (block average), as 0–255 floats. */
export function greyCopy(p:Pixels,edge=SCORE_EDGE):{w:number;h:number;grey:Float32Array}{
 const step=Math.max(1,Math.ceil(Math.max(p.width,p.height)/edge)),w=Math.max(1,Math.floor(p.width/step)),h=Math.max(1,Math.floor(p.height/step)),grey=new Float32Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let sum=0,count=0;
  for(let dy=0;dy<step;dy++)for(let dx=0;dx<step;dx++){const sx=x*step+dx,sy=y*step+dy;if(sx<p.width&&sy<p.height){const o=(sy*p.width+sx)*4;sum+=.299*p.data[o]!+.587*p.data[o+1]!+.114*p.data[o+2]!;count++;}}
  grey[y*w+x]=count?sum/count:0;
 }
 return {w,h,grey};
}
/** Variance of the 4-neighbour Laplacian on a small grey copy: low means few sharp edges (blurry or plain). */
export function blurScore(p:Pixels):number{
 const {w,h,grey}=greyCopy(p);
 if(w<3||h<3)return 0;
 let sum=0,sumSq=0,n=0;
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=y*w+x,v=4*grey[i]!-grey[i-1]!-grey[i+1]!-grey[i-w]!-grey[i+w]!;
  sum+=v;sumSq+=v*v;n++;
 }
 const mean=sum/n;return sumSq/n-mean*mean;
}
export const isBlurry=(p:Pixels)=>blurScore(p)<BLUR_MIN_VARIANCE;
export const isDark=(p:Pixels)=>darkScore(p)<DARK_MAX_LUMINANCE;

/** SHA-256 of the original bytes as lowercase hex (two photos with equal hashes are the same file). */
export async function sha256Hex(bytes:Uint8Array):Promise<string>{
 const digest=await crypto.subtle.digest('SHA-256',bytes as Uint8Array<ArrayBuffer>);
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
/**
 * True when a JPEG holds an EXIF (APP1 "Exif") segment before its picture data. The prepared photos must never have one
 * (GPS and camera details are dropped by drawing through a canvas); a photo that does is refused rather than sent.
 */
export function hasExifSegment(bytes:Uint8Array):boolean{
 if(bytes.length<4||bytes[0]!==0xFF||bytes[1]!==0xD8)return false;
 let i=2;
 while(i+4<=bytes.length){
  if(bytes[i]!==0xFF){i++;continue;}
  const marker=bytes[i+1]!;
  if(marker===0xFF){i++;continue;}
  if(marker===0xDA||marker===0xD9)return false; // start of picture data / end: headers are over
  if(marker===0x01||(marker>=0xD0&&marker<=0xD8)){i+=2;continue;} // markers without a length
  const length=(bytes[i+2]!<<8)|bytes[i+3]!;
  if(length<2)return false;
  if(marker===0xE1&&bytes[i+4]===0x45&&bytes[i+5]===0x78&&bytes[i+6]===0x69&&bytes[i+7]===0x66)return true; // "Exif"
  i+=2+length;
 }
 return false;
}

export interface Encoded {readonly blob:Blob;readonly w:number;readonly h:number;readonly quality:number}
/**
 * Finds the first picture at or under `maxBytes`: quality 0.85, 0.75, 0.65, 0.6 at the planned size; if the floor is still
 * too big, the long edge shrinks (×0.85, ×0.72, ×0.61) and the quality steps run again. Throws 'size' when nothing fits.
 */
export async function encodeUnderLimit(width:number,height:number,encode:(w:number,h:number,quality:number)=>Promise<Blob>,maxBytes=MAX_BYTES):Promise<Encoded>{
 const base=resizePlan(width,height);
 for(const shrink of SHRINK_STEPS){
  const w=Math.max(1,Math.round(base.w*shrink)),h=Math.max(1,Math.round(base.h*shrink));
  for(const quality of QUALITY_LADDER){const blob=await encode(w,h,quality);if(blob.size<=maxBytes)return {blob,w,h,quality};}
 }
 throw new Error('size');
}
