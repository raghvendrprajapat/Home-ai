import {MAX_DECODED_PIXELS,MAX_PHOTO_BYTES,decodeUpright} from '../visualizer/photo-prep';
import type {Pixels} from '../visualizer/photo-prep';
import {toBlob} from '../visualizer/result-export';
import {acceptedType,encodeUnderLimit,hasExifSegment,isBlurry,isDark,resizePlan,sha256Hex,shapeProblem,SCORE_EDGE} from './photos';
import type {PhotoHint,PhotoProblem} from './photos';

/** One prepared photo: the JPEG that would be sent (no EXIF), its size, the hints, and the hash of the original bytes. */
export interface PreparedPhoto {
 readonly id:string;readonly name:string;readonly blob:Blob;readonly url:string;
 readonly width:number;readonly height:number;readonly hints:readonly PhotoHint[];readonly hash:string;
}
export class PhotoError extends Error{constructor(readonly problem:PhotoProblem){super(problem);}}

let counter=0;
const nextId=()=>`photo-${Date.now().toString(36)}-${(counter++).toString(36)}`;

/**
 * Prepares one chosen file on the device (R4): checks the file, decodes it upright (the Room photo decoder), checks the
 * shape, draws it at a long edge of at most 1568 px, encodes JPEG with the synchronous encoder (D100) at falling
 * quality until it is at most 900 KB, measures blur and darkness on a small copy, and hashes the original bytes.
 * Drawing through a canvas drops EXIF and GPS; the result is checked again and refused if an EXIF segment is found.
 * Throws a PhotoError whose `problem` says why; it never sends anything anywhere.
 */
export async function preparePhotoFile(file:File):Promise<PreparedPhoto>{
 if(!acceptedType(file.type))throw new PhotoError('type');
 if(file.size<1||file.size>MAX_PHOTO_BYTES)throw new PhotoError('size');
 let upright;try{upright=await decodeUpright(file);}catch{throw new PhotoError('decode');}
 const canvas=document.createElement('canvas'),small=document.createElement('canvas');
 try{
  const {width,height}=upright;
  const shape=shapeProblem(width,height);if(shape)throw new PhotoError(shape);
  if(width*height>MAX_DECODED_PIXELS)throw new PhotoError('size');
  const encoded=await encodeUnderLimit(width,height,async(w,h,quality)=>{
   canvas.width=w;canvas.height=h;
   const context=canvas.getContext('2d');if(!context)throw new PhotoError('decode');
   context.imageSmoothingQuality='high';context.drawImage(upright.source,0,0,w,h);
   return toBlob(canvas,'image/jpeg',quality);
  });
  if(hasExifSegment(new Uint8Array(await encoded.blob.arrayBuffer())))throw new PhotoError('decode');
  // The scores come from a small copy: cheap on a budget phone, and the same scale for every photo.
  const scorePlan=resizePlan(width,height,SCORE_EDGE);small.width=scorePlan.w;small.height=scorePlan.h;
  const sctx=small.getContext('2d',{willReadFrequently:true});if(!sctx)throw new PhotoError('decode');
  sctx.drawImage(upright.source,0,0,scorePlan.w,scorePlan.h);
  const pixels:Pixels={width:scorePlan.w,height:scorePlan.h,data:sctx.getImageData(0,0,scorePlan.w,scorePlan.h).data};
  const hints:PhotoHint[]=[];if(isBlurry(pixels))hints.push('blurry');if(isDark(pixels))hints.push('dark');
  const hash=await sha256Hex(new Uint8Array(await file.arrayBuffer()));
  return {id:nextId(),name:file.name,blob:encoded.blob,url:URL.createObjectURL(encoded.blob),width:encoded.w,height:encoded.h,hints,hash};
 }catch(error){
  if(error instanceof PhotoError)throw error;
  throw new PhotoError(error instanceof Error&&error.message==='size'?'size':'decode');
 }finally{upright.release();canvas.width=canvas.height=0;small.width=small.height=0;}
}
