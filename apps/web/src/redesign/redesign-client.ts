import {aiSize,base64Bytes,encodeAlphaMaskPng,UPLOAD_LIMITS} from '../visualizer/ai-prep';
import type {Pixels} from '../visualizer/photo-prep';
import {PROGRESS_FALLBACK_MS,send,TestAiError} from '../visualizer/test-surface';
import type {TestPhase,Transport} from '../visualizer/test-surface';
import {CUSTOM_STYLE,MAX_CUSTOM,MAX_ELEMENTS} from './catalogue';
import type {DesignMode,Strictness} from './catalogue';
import {MAX_ITEM_TEXT,MAX_REFINE} from './edit-catalogue';
import type {EditAction} from './edit-catalogue';

/**
 * D95 AI Redesign, in AI test mode (owner-only access code, no account). One design = ONE POST to /api/room-ai/design:
 * the whole photo stretched to an OpenAI size as JPEG (no mask), plus the chosen ids. The prompt is fixed on the server.
 * The answer (a JPEG at the AI size) is returned as it is; the page shows it stretched back over the photo's frame, so
 * it lines up with the original. Nothing is stored and nothing is retried (each call costs the owner money).
 */
export interface DesignChoice {
 readonly mode:DesignMode;
 /** For garden: the optional sub-type, or ''. */
 readonly space:string;
 /** A preset id, or CUSTOM_STYLE with `custom` = the owner's own style words (3–300 characters). */
 readonly style:string;
 readonly custom:string;
 readonly mood:string|null;
 readonly palette:string|null;
 readonly strictness:Strictness;
 /** Garden only (ignored otherwise): up to 6 element ids and a maintenance level. */
 readonly elements:readonly string[];
 readonly maintenance:string|null;
}
/** D98 one edit of a design version (MASTER §3.4). Only the fields of the chosen tool are sent. */
export interface EditRequest {
 readonly action:EditAction;
 /** Replace / Add: an item id, or typed words (3–200 characters) instead. */
 readonly item:string|null;readonly itemText:string;readonly material:string|null;
 /** #rrggbb: an item's colour (Replace / Add) or the new colour (Recolour). */
 readonly colour:string|null;
 /** Recolour: a finish instead of a colour, and whether the light stays as it is. */
 readonly finish:string|null;readonly keepLighting:boolean;
 readonly level:string|null;readonly density:string|null;readonly lighting:string|null;
 /** Refine: the instruction (3–300 characters). */
 readonly text:string;
 /** Furnish: the style of the version being edited, when it has one. */
 readonly style:string|null;
}
/** The form fields of an edit, after `action`. */
export function editFields(request:EditRequest):[string,string][]{
 const f:[string,string][]=[];
 switch(request.action){
  case 'replace':case 'add':
   if(request.item)f.push(['item',request.item]);else f.push(['itemText',request.itemText.trim().slice(0,MAX_ITEM_TEXT)]);
   if(request.material)f.push(['material',request.material]);if(request.colour)f.push(['colour',request.colour]);break;
  case 'remove':break;
  case 'recolour':if(request.colour)f.push(['colour',request.colour]);else f.push(['finish',request.finish??'matte']);f.push(['keepLighting',request.keepLighting?'1':'0']);break;
  case 'declutter':f.push(['level',request.level??'light']);break;
  case 'furnish':f.push(['density',request.density??'standard']);if(request.style&&request.style!==CUSTOM_STYLE)f.push(['style',request.style]);break;
  case 'lighting':f.push(['lighting',request.lighting??'daylight']);break;
  case 'refine':f.push(['text',request.text.trim().slice(0,MAX_REFINE)]);break;
 }
 return f;
}
export interface RedesignOptions {
 /** For example https://example.vercel.app/api (testModeConfig). */
 readonly base:string;
 /** The photo as JPEG at exactly width × height. */
 readonly jpeg:(pixels:Pixels,width:number,height:number,quality:number)=>Promise<Blob>;
 /** D98: the picture as PNG at exactly width × height (sent with a mask: OpenAI wants both in the same format). */
 readonly png:(pixels:Pixels,width:number,height:number)=>Promise<Blob>;
 readonly transport:Transport;
 /** The access code kept on this device, or null (then NEED_CODE). */
 readonly code:()=>string|null;
 readonly timeoutMs?:number;
 readonly progressFallbackMs?:number;
}
export interface RedesignAi {
 design(photo:Pixels,choice:DesignChoice,signal:AbortSignal,onPhase?:(phase:TestPhase,percent?:number)=>void):Promise<Blob>;
 /** D98: one edit of `base` (a version at the photo's size); `mask` (one byte per pixel of `base`) for region tools. */
 edit(base:Pixels,request:EditRequest,mask:Uint8Array|null,signal:AbortSignal,onPhase?:(phase:TestPhase,percent?:number)=>void):Promise<Blob>;
}
/** The client waits a little longer than the server's own 280 s limit for OpenAI. */
export const DESIGN_TIMEOUT_MS=295_000;
const aborted=()=>new DOMException('AI design cancelled.','AbortError');
const check=(signal:AbortSignal)=>{if(signal.aborted)throw aborted();};

/** The form fields sent with the photo; empty optional choices are left out. */
export function designFields(choice:DesignChoice):[string,string][]{
 const fields:[string,string][]=[['mode',choice.mode],['space',choice.space],['style',choice.style],['strictness',choice.strictness]];
 if(choice.style===CUSTOM_STYLE)fields.push(['custom',choice.custom.trim().slice(0,MAX_CUSTOM)]);
 if(choice.mood)fields.push(['mood',choice.mood]);
 if(choice.palette)fields.push(['palette',choice.palette]);
 if(choice.mode==='garden'){
  if(choice.elements.length)fields.push(['elements',choice.elements.slice(0,MAX_ELEMENTS).join(',')]);
  if(choice.maintenance)fields.push(['maintenance',choice.maintenance]);
 }
 return fields;
}

export function createRedesignAi(options:RedesignOptions):RedesignAi{
 const base=options.base.replace(/\/+$/,'');let running=false;
 /** One POST with the picture (and mask) chosen by `files`, which may step the size down to fit the upload limit. */
 const call=async(photo:Pixels,files:(size:{width:number;height:number})=>Promise<{room:Blob;name:string;mask?:Blob}|null>,fields:[string,string][],signal:AbortSignal,onPhase?:(phase:TestPhase,percent?:number)=>void):Promise<Blob>=>{
  if(running)throw new TestAiError('RUNNING');
  const code=options.code();if(!code)throw new TestAiError('NEED_CODE');
  let size=aiSize(photo.width,photo.height);if(!size)throw new TestAiError('SHAPE');
  running=true;
  try{
   onPhase?.('preparing');
   // The size steps down (never below OpenAI's minimum) until the files fit the upload limit.
   let picked:{room:Blob;name:string;mask?:Blob}|null=null;
   for(let tries=0;tries<6&&size&&!picked;tries++){
    picked=await files(size);check(signal);
    if(picked)break;
    const smaller=aiSize(photo.width,photo.height,Math.floor(Math.max(size.width,size.height)*.85));
    if(!smaller||smaller.width===size.width&&smaller.height===size.height)break;size=smaller;
   }
   if(!picked)throw new TestAiError('TOO_BIG');
   const form=new FormData();form.append('room',picked.room,picked.name);if(picked.mask)form.append('mask',picked.mask,'mask.png');
   for(const [name,value] of fields)form.append(name,value);
   onPhase?.('uploading',0);
   let waiting=false;
   const toWaiting=()=>{if(!waiting){waiting=true;onPhase?.('waiting');}};
   const fallback=setTimeout(toWaiting,options.progressFallbackMs??PROGRESS_FALLBACK_MS);
   let body:Record<string,unknown>;
   try{
    body=await send(options.transport,`${base}/room-ai/design`,form,code,signal,options.timeoutMs??DESIGN_TIMEOUT_MS,fraction=>{
     clearTimeout(fallback);if(waiting)return;if(fraction>=1)toWaiting();else onPhase?.('uploading',Math.max(0,Math.min(99,Math.round(fraction*100))));
    });
   }finally{clearTimeout(fallback);}
   onPhase?.('finishing');
   const bytes=base64Bytes(body.image);
   if(!bytes||bytes[0]!==0xff||bytes[1]!==0xd8||bytes[2]!==0xff)throw new TestAiError('RESULT');
   check(signal);
   return new Blob([bytes as Uint8Array<ArrayBuffer>],{type:'image/jpeg'});
  }finally{running=false;}
 };
 /** JPEG quality steps down first (0.9, 0.8, 0.7); null when even 0.7 is over the limit at this size. */
 const jpegRoom=async(photo:Pixels,size:{width:number;height:number})=>{
  for(const quality of [.9,.8,.7]){const blob=await options.jpeg(photo,size.width,size.height,quality);if(blob.size<=UPLOAD_LIMITS.room)return {room:blob,name:'room.jpg'};}
  return null;
 };
 return {
  design(photo,choice,signal,onPhase){return call(photo,size=>jpegRoom(photo,size),designFields(choice),signal,onPhase);},
  edit(picture,request,mask,signal,onPhase){
   if(mask&&mask.length!==picture.width*picture.height)return Promise.reject(new TestAiError('UNEXPECTED'));
   const fields:[string,string][]=[['action',request.action],...editFields(request)];
   return call(picture,async size=>{
    if(!mask)return jpegRoom(picture,size);
    const maskPng=await encodeAlphaMaskPng(mask,picture.width,picture.height,size.width,size.height),room=await options.png(picture,size.width,size.height);
    return room.size<=Math.min(UPLOAD_LIMITS.room,UPLOAD_LIMITS.total-maskPng.size-16_384)&&maskPng.size<=UPLOAD_LIMITS.mask?{room,name:'room.png',mask:maskPng}:null;
   },fields,signal,onPhase);
  },
 };
}
