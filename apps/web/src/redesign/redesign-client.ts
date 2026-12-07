import {aiSize,base64Bytes,UPLOAD_LIMITS} from '../visualizer/ai-prep';
import type {Pixels} from '../visualizer/photo-prep';
import {PROGRESS_FALLBACK_MS,send,TestAiError} from '../visualizer/test-surface';
import type {TestPhase,Transport} from '../visualizer/test-surface';
import {CUSTOM_STYLE,MAX_CUSTOM,MAX_ELEMENTS} from './catalogue';
import type {DesignMode,Strictness} from './catalogue';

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
export interface RedesignOptions {
 /** For example https://example.vercel.app/api (testModeConfig). */
 readonly base:string;
 /** The photo as JPEG at exactly width × height. */
 readonly jpeg:(pixels:Pixels,width:number,height:number,quality:number)=>Promise<Blob>;
 readonly transport:Transport;
 /** The access code kept on this device, or null (then NEED_CODE). */
 readonly code:()=>string|null;
 readonly timeoutMs?:number;
 readonly progressFallbackMs?:number;
}
export interface RedesignAi {
 design(photo:Pixels,choice:DesignChoice,signal:AbortSignal,onPhase?:(phase:TestPhase,percent?:number)=>void):Promise<Blob>;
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
 return {async design(photo,choice,signal,onPhase){
  if(running)throw new TestAiError('RUNNING');
  const code=options.code();if(!code)throw new TestAiError('NEED_CODE');
  let size=aiSize(photo.width,photo.height);if(!size)throw new TestAiError('SHAPE');
  running=true;
  try{
   onPhase?.('preparing');
   // JPEG quality steps down first, then the size (never below OpenAI's minimum), until the photo fits the upload limit.
   let room:Blob|null=null;
   for(let tries=0;tries<6&&size&&!room;tries++){
    for(const quality of [.9,.8,.7]){const blob=await options.jpeg(photo,size.width,size.height,quality);check(signal);if(blob.size<=UPLOAD_LIMITS.room){room=blob;break;}}
    if(room)break;
    const smaller=aiSize(photo.width,photo.height,Math.floor(Math.max(size.width,size.height)*.85));
    if(!smaller||smaller.width===size.width&&smaller.height===size.height)break;size=smaller;
   }
   if(!room)throw new TestAiError('TOO_BIG');
   const form=new FormData();form.append('room',room,'room.jpg');
   for(const [name,value] of designFields(choice))form.append(name,value);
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
 }};
}
