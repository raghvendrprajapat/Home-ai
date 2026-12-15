import {Capacitor} from '@capacitor/core';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {ChangeEvent,DragEvent,ReactNode} from 'react';
import {message} from '../i18n/messages';
import type {Locale,MessageKey} from '../i18n/messages';
import {LanguageToggle} from '../home/LanguageToggle';
import {Icon} from '../ui/Icon';
import {useUi} from '../ui/state';
import {AiCodePrompt} from '../visualizer/AiCodePrompt';
import {AiConsent} from '../visualizer/AiConsent';
import {browserTestCodec,scaledJpeg} from '../visualizer/ai-codec';
import {CompareSlider,DESIGN_STEPS} from '../visualizer/CompareSlider';
import {aiSize} from '../visualizer/ai-prep';
import {compositeInMask} from '../visualizer/ai-image';
import {decodeMask,encodeMask,MaskHistory} from '../visualizer/mask';
import type {DirtyRect} from '../visualizer/mask';
import type {Point} from '../visualizer/homography';
import {preparePhoto} from '../visualizer/photo-prep';
import type {PhotoLimits,Pixels,PhotoProblem} from '../visualizer/photo-prep';
import {canShareImages,encodeResult,saveResult,shareResult} from '../visualizer/result-export';
import type {SaveOutcome} from '../visualizer/result-export';
import {forgetCode,giveTestConsent,hasTestConsent,loadCode,saveCode,testModeConfig} from '../visualizer/test-mode';
import {createTestAi,TestAiError,xhrTransport} from '../visualizer/test-surface';
import type {TestAiProblem,TestPhase} from '../visualizer/test-surface';
import {CUSTOM_STYLE,GARDEN_ELEMENTS,MAINTENANCE,MAX_CUSTOM,MAX_ELEMENTS,MAX_PHOTO_MB,MIN_CUSTOM,MIN_SHORT_EDGE,MODES,MOODS,PALETTES,PHOTO_TYPES,pick,SPACES,STRICTNESS,STYLES} from './catalogue';
import type {DesignMode,Strictness} from './catalogue';
import {createRedesignAi} from './redesign-client';
import {DesignList} from './DesignList';
import {cropPixels,PhotoCrop,rotatePixels} from './PhotoTools';
import {ResultFeedback} from './ResultFeedback';
import {RedesignFaq} from './RedesignFaq';
import {introSeen,RedesignIntro,rememberIntro} from './RedesignIntro';
import {coverage,draftRequest,EditOptions,MaskPainter,PaintBar,START_DRAFT,usesMask} from './EditTools';
import type {EditDraft,PaintTool} from './EditTools';
import {EDIT_TOOLS} from './edit-catalogue';
import {defaultName,DesignProjects,DesignStoreError,MAX_PROJECT_VERSIONS,MAX_PROJECTS,MemoryDesignPort,openDesignProjects,treeOrder} from './design-projects';
import type {DesignProject,DesignVersion,StoreProblem} from './design-projects';
import type {DesignChoice,EditRequest,RedesignAi} from './redesign-client';

/**
 * D95 AI Redesign, the third section of the start screen: one photo (a room, the outside of a building or a garden), a
 * few clear choices, then one AI picture per tap of "Make design", shown before/after over the same frame. Works only
 * in AI test mode (owner's private code, consent first); without it the choices are visible but nothing can be sent.
 * D97: designs are kept on this device as projects with a version tree (design-projects.ts); nothing is uploaded except
 * on "Make design" or "Run again".
 */
export function RedesignPage({onHome}:{onHome():void}){
 const ui=useUi(),t=(key:MessageKey)=>message(ui.locale,key as 'brandName'); // plain keys only
 const ai=useMemo(()=>{
  const config=testModeConfig(import.meta.env,Capacitor.isNativePlatform(),location.origin);
  return config?createRedesignAi({base:config.base,jpeg:scaledJpeg,png:browserTestCodec.png,transport:xhrTransport,code:loadCode}):null;
 },[]);
 // D99 Tap (AI): the Room photo tap-to-select client (Meta SAM 2 through fal.ai, /api/room-ai/segment).
 const tap=useMemo(()=>{
  const config=testModeConfig(import.meta.env,Capacitor.isNativePlatform(),location.origin);
  if(!config)return undefined;const client=createTestAi({base:config.base,codec:browserTestCodec,transport:xhrTransport,code:loadCode});
  return (picture:Pixels,point:Point,signal:AbortSignal)=>client.segment(picture,point,signal);
 },[]);
 // D97: the list of designs when there are any, otherwise straight to a new design.
 const [store,setStore]=useState<DesignProjects|null>(null),[screen,setScreen]=useState<{kind:'list'}|{kind:'edit';id:string|null;n:number}|null>(null);
 useEffect(()=>{
  let live=true;
  void openDesignProjects().then(async opened=>{const n=await opened.count().catch(()=>0);if(live){setStore(opened);setScreen(n?{kind:'list'}:{kind:'edit',id:null,n:0});}});
  return ()=>{live=false;};
 },[]);
 const edit=(id:string|null)=>setScreen(previous=>({kind:'edit',id,n:(previous?.kind==='edit'?previous.n:0)+1}));
 return <main className="section-page design-page" data-section="redesign">
  <header className="section-bar">
   <button type="button" className="home-button" aria-label={t('homeBackLabel')} onClick={onHome}><Icon name="home"/><span>{t('homeBack')}</span></button>
   <h1>{t('startDesignTitle')}</h1>
   <LanguageToggle/>
  </header>
  {store&&screen&&(screen.kind==='list'
   ?<div className="section-body design-body"><DesignList locale={ui.locale} store={store} onOpen={edit} onNew={()=>edit(null)}/></div>
   :<RedesignView key={screen.n} locale={ui.locale} ai={ai} store={store} projectId={screen.id} onList={()=>setScreen({kind:'list'})} tap={tap}/>)}
  {store&&screen&&<div className="section-body design-body"><RedesignFaq locale={ui.locale}/></div>}
 </main>;
}

type Note={kind:'problem';code:TestAiProblem}|{kind:'text';key:MessageKey}|{kind:'saved';outcome:SaveOutcome}|{kind:'store';code:StoreProblem};
type DesignPhotoProblem=PhotoProblem|'shape';
export const MAX_COUNT=4;
const bytes=async(blob:Blob)=>new Uint8Array(await blob.arrayBuffer());
/** A thumbnail's size: the long side at most 240 px, the same shape. */
export function thumbSize(width:number,height:number):{width:number;height:number}{
 const scale=Math.min(1,240/Math.max(width,height));return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
async function browserThumb(image:Blob,width:number,height:number):Promise<Blob>{
 const size=thumbSize(width,height),pixels=await browserTestCodec.decode(image,size.width,size.height);
 return scaledJpeg(pixels,size.width,size.height,.8);
}
const objectUrl=(blob:Blob)=>typeof URL.createObjectURL==='function'?URL.createObjectURL(blob):'';
const revoke=(url:string)=>{if(url&&typeof URL.revokeObjectURL==='function')URL.revokeObjectURL(url);};
/** Saves or shares one version at the photo's own size (the AI answer is stretched back), with the preview label. */
async function saveVersion(image:Blob,photo:Pixels,label:string,share:boolean,title:string):Promise<SaveOutcome>{
 let pixels:Pixels;try{pixels=await browserTestCodec.decode(image,photo.width,photo.height);}catch{return 'failed';}
 return share?shareResult(pixels,label,title):saveResult(pixels,label);
}
/** D96 photo rules (MASTER §3.2): JPEG, PNG, WebP or HEIC (some phones give HEIC files no type), at most 25 MB. */
export function designFileProblem(file:Pick<File,'type'|'size'|'name'>):DesignPhotoProblem|null{
 const heicByName=!file.type&&/\.(heic|heif)$/i.test(file.name);
 if(!PHOTO_TYPES.includes(file.type)&&!heicByName)return 'type';
 return file.size<1||file.size>MAX_PHOTO_MB*1024*1024?'size':null;
}
const LIMITS:PhotoLimits={maxBytes:MAX_PHOTO_MB*1024*1024,minShort:MIN_SHORT_EDGE};

export interface RedesignViewProps {
 readonly locale:Locale;
 readonly ai:RedesignAi|null;
 /** D97: where designs are kept (a memory store when not given). */
 readonly store?:DesignProjects;
 /** An existing design to open, or null for a new photo. */
 readonly projectId?:string|null;
 /** Batch 4: show the first-run intro cards (default: only for a new design, until skipped or finished once). */
 readonly showIntro?:boolean;
 /** Back to "My designs" (hidden when not given). */
 readonly onList?:()=>void;
 /** Replaced in unit tests (jsdom has no canvas). */
 readonly prepare?:(file:File,limits:PhotoLimits)=>Promise<Pixels>;
 readonly preview?:(pixels:Pixels)=>Promise<Blob>;
 readonly decode?:(image:Blob,width:number,height:number)=>Promise<Pixels>;
 readonly thumb?:(image:Blob,width:number,height:number)=>Promise<Blob>;
 readonly save?:typeof saveVersion;
 readonly canShare?:boolean;
 /** D99 Tap (AI): the surface around one point of the picture, or null when nothing was found. Absent without AI. */
 readonly tap?:((picture:Pixels,point:Point,signal:AbortSignal)=>Promise<{box:DirtyRect;data:Uint8Array}|null>)|undefined;
}

function Chips<T extends string>({name,legend,hideLegend=false,value,options,onChange,render}:{name:string;legend:string;hideLegend?:boolean;value:T|null;options:readonly {readonly id:T|null;readonly text:string}[];onChange(value:T|null):void;render?(id:T|null):ReactNode}){
 return <fieldset className="design-chips"><legend className={hideLegend?'visually-hidden':'design-legend'}>{legend}</legend>
  {options.map(option=><label key={option.id??'any'} className="design-chip" data-choice={option.id??'any'}>
   <input type="radio" name={name} checked={value===option.id} onChange={()=>onChange(option.id)}/>
   <span>{render?.(option.id)}{option.text}</span>
  </label>)}
 </fieldset>;
}

export function RedesignView({locale,ai,store:given,projectId=null,showIntro,onList,prepare=preparePhoto,preview=pixels=>encodeResult(pixels,'image/jpeg'),decode=browserTestCodec.decode,thumb=browserThumb,save=saveVersion,canShare=canShareImages(),tap}:RedesignViewProps){
 const t=(key:MessageKey)=>message(locale,key as 'brandName'); // plain keys only
 const [store]=useState(()=>given??new DesignProjects(new MemoryDesignPort(),false));
 const [photo,setPhoto]=useState<Pixels|null>(null),[photoUrl,setPhotoUrl]=useState(''),[photoProblem,setPhotoProblem]=useState<DesignPhotoProblem|null>(null);
 const [mode,setMode]=useState<DesignMode>('interior'),[space,setSpace]=useState('living'),[style,setStyle]=useState('modern'),[custom,setCustom]=useState('');
 const [mood,setMood]=useState<string|null>(null),[palette,setPalette]=useState<string|null>(null),[strictness,setStrictness]=useState<Strictness>('strict');
 const [elements,setElements]=useState<readonly string[]>([]),[maintenance,setMaintenance]=useState<string|null>(null),[count,setCount]=useState(1);
 const [phase,setPhase]=useState<{phase:TestPhase;percent?:number|undefined;n:number;total:number}|null>(null),[status,setStatus]=useState<Note|null>(null),[partial,setPartial]=useState<{done:number;total:number}|null>(null);
 const [ask,setAsk]=useState<{kind:'code';wrong:boolean}|{kind:'consent'}|null>(null),[hasCode,setHasCode]=useState(()=>!!loadCode());
 const [project,setProject]=useState<DesignProject|null>(null),[versions,setVersions]=useState<readonly DesignVersion[]>([]),[current,setCurrent]=useState<string|null>(null);
 const [urls,setUrls]=useState<ReadonlyMap<string,string>>(new Map()),[askDelete,setAskDelete]=useState<string|null>(null);
 const [view,setView]=useState<'slider'|'side'>('slider'),[full,setFull]=useState(false);
 const file=useRef<HTMLInputElement>(null),abort=useRef<AbortController|null>(null),photoUrlRef=useRef(''),photoBlob=useRef<Blob|null>(null),result=useRef<HTMLElement>(null);
 const images=useRef(new Map<string,{url:string;blob:Blob}>()),pending=useRef<(()=>void)|null>(null);
 // D98 editing: the tool and its options, the marking tool and size, and the marked area (kept after a failure).
 const [editing,setEditing]=useState(false),[draft,setDraft]=useState<EditDraft>(START_DRAFT),[paint,setPaint]=useState<PaintTool>('brush'),[brushSize,setBrushSize]=useState(40),[maskTick,setMaskTick]=useState(0);
 const [cropping,setCropping]=useState(false),[dropping,setDropping]=useState(false),[intro,setIntro]=useState(()=>showIntro??(!projectId&&!introSeen()));
 const maskRef=useRef<MaskHistory|null>(null),tapRun=useRef<AbortController|null>(null);
 const [tapNote,setTapNote]=useState<{kind:'busy'|'added'|'nothing'}|{kind:'problem';code:TestAiProblem}|null>(null);
 const remember=useCallback((id:string,blob:Blob)=>{if(!images.current.has(id)){images.current.set(id,{url:objectUrl(blob),blob});setUrls(new Map([...images.current].map(([k,v])=>[k,v.url])));}},[]);
 const load=useCallback(async(id:string)=>{if(images.current.has(id))return images.current.get(id)!.blob;const image=await store.picture(id);const blob=new Blob([image.jpeg as Uint8Array<ArrayBuffer>],{type:'image/jpeg'});remember(id,blob);return blob;},[remember,store]);
 useEffect(()=>()=>{abort.current?.abort();for(const v of images.current.values())revoke(v.url);revoke(photoUrlRef.current);},[]);
 useEffect(()=>{if(!full)return;const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setFull(false);};window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);},[full]);
 // An existing design: its photo, its versions, and the newest version's choices.
 useEffect(()=>{
  if(!projectId)return;let live=true;
  void (async()=>{
   try{
    const opened=await store.open(projectId),root=opened.versions.find(v=>v.action==='photo');if(!root)throw new DesignStoreError('damaged');
    const image=await store.picture(root.imageId),blob=new Blob([image.jpeg as Uint8Array<ArrayBuffer>],{type:'image/jpeg'}),pixels=await decode(blob,image.width,image.height);
    if(!live)return;
    photoBlob.current=blob;const url=objectUrl(blob);revoke(photoUrlRef.current);photoUrlRef.current=url;setPhoto(pixels);setPhotoUrl(url);
    setProject(opened.project);setVersions(opened.versions);
    const newest=[...opened.versions].filter(v=>v.action!=='photo').sort((a,b)=>b.number-a.number)[0];
    setCurrent(newest?.id??null);
    const last=newest?.choice??null;setMode(last?.mode??opened.project.mode);setSpace(last?.space??opened.project.space);
    if(last){setStyle(last.style);setCustom(last.custom);setMood(last.mood);setPalette(last.palette);setStrictness(last.strictness);setElements(last.elements);setMaintenance(last.maintenance);}
   }catch(e){if(live)setStatus({kind:'store',code:e instanceof DesignStoreError?e.code:'failed'});}
  })();
  return ()=>{live=false;};
 },[decode,projectId,store]);
 const designs=versions.filter(v=>v.action!=='photo'); // made designs and their edits
 const busy=phase!==null,shown=designs.find(v=>v.id===current)??[...designs].sort((a,b)=>b.number-a.number)[0]??null;
 // Thumbnails of every version and the full picture of the shown one.
 useEffect(()=>{
  let live=true;
  void (async()=>{for(const id of [...(shown?[shown.imageId]:[]),...versions.map(v=>v.thumbId)]){if(!live)return;try{await load(id);}catch{/* shown without a picture */}}})();
  return ()=>{live=false;};
 },[load,shown,versions]);
 const styleText=(id:string)=>id===CUSTOM_STYLE?t('designStyleCustom'):pick(STYLES.find(s=>s.id===id)?.label??['',''],locale);
 const toolText=(id:string)=>pick(EDIT_TOOLS.find(x=>x.id===id)?.label??['',''],locale);
 const versionText=(v:DesignVersion)=>v.action==='edit'&&v.edit?toolText(v.edit.action):styleText(v.choice?.style??'');
 const versionLabel=(v:DesignVersion)=>message(locale,'designVersion',{n:v.number,style:versionText(v)});
 const chosenStyle=STYLES.find(s=>s.id===style);
 const leaveProject=()=>{setProject(null);setVersions([]);setCurrent(null);setAskDelete(null);setPartial(null);};

 /** A decoded photo becomes the working photo (also after a turn or a crop). A new photo starts a new design. */
 const showPhoto=async(pixels:Pixels,fresh:boolean)=>{
  if(!aiSize(pixels.width,pixels.height)){setPhotoProblem('shape');return;}
  const blob=await preview(pixels),url=objectUrl(blob);
  revoke(photoUrlRef.current);photoUrlRef.current=url;photoBlob.current=blob;if(fresh)leaveProject();setPhoto(pixels);setPhotoUrl(url);
  maskRef.current=null;setMaskTick(n=>n+1);
 };
 const choose=(event:ChangeEvent<HTMLInputElement>)=>{const picked=event.target.files?.[0];event.target.value='';if(picked)void take(picked);};
 /** D100: a photo dropped on step 1 (computer) is checked exactly like a chosen one. */
 const drop=(event:DragEvent<HTMLElement>)=>{event.preventDefault();setDropping(false);const picked=event.dataTransfer.files[0];if(picked)void take(picked);};
 const take=async(picked:File)=>{
  if(busy)return;
  setPhotoProblem(null);setStatus(null);setCropping(false);
  const early=designFileProblem(picked);if(early){setPhotoProblem(early);return;}
  try{
   // A HEIC file without a type is given one, so the decoder is at least tried (Chrome usually cannot open HEIC).
   const typed=picked.type?picked:new File([picked],picked.name,{type:'image/heic'});
   // A new photo starts a new design; the one shown before stays in My designs.
   await showPhoto(await prepare(typed,LIMITS),true);
  }catch(error){
   const code=error instanceof Error?error.message:'';setPhotoProblem(code==='type'||code==='size'||code==='small'||code==='heic'?code:'decode');
  }
 };
 const choice=():DesignChoice=>({mode,space,style,custom:style===CUSTOM_STYLE?custom.trim():'',mood,palette,strictness,elements:mode==='garden'?elements:[],maintenance:mode==='garden'?maintenance:null});
 const typeName=(c:DesignChoice)=>c.mode==='garden'&&!c.space?t('designGardenName'):pick(SPACES[c.mode].find(s=>s.id===c.space)?.label??['',''],locale)||t('designProjectLabel');
 /** `count` pictures, one paid call each, one after the other. Each is saved as a version under `parentId` (the photo for Make design). */
 const run=async(chosen:DesignChoice,parent:DesignVersion|null)=>{
  if(!ai||!photo||!photoBlob.current||abort.current)return;
  const controller=new AbortController(),total=count;abort.current=controller;
  setStatus(null);setPartial(null);setAskDelete(null);setPhase({phase:'preparing',n:1,total});
  let done=0,currentProject=project;
  try{
   if(!currentProject){
    if(await store.count()>=MAX_PROJECTS)throw new DesignStoreError('projects');
    const small=await thumb(photoBlob.current,photo.width,photo.height);
    const created=await store.create({name:defaultName(typeName(chosen),Date.now(),locale),mode:chosen.mode,space:chosen.space,
     photo:{jpeg:await bytes(photoBlob.current),width:photo.width,height:photo.height},thumb:{jpeg:await bytes(small),...thumbSize(photo.width,photo.height)}});
    currentProject=created.project;setProject(created.project);setVersions(created.versions);
    parent=null;
   }
   let list=currentProject===project?[...versions]:[...(await store.open(currentProject.id)).versions];
   const parentId=parent?.parentId??list.find(v=>v.action==='photo')!.id;
   if(list.length+total>MAX_PROJECT_VERSIONS)throw new DesignStoreError('versions');
   for(let n=1;n<=total;n++){
    setPhase({phase:'preparing',n,total});
    const image=await ai.design(photo,chosen,controller.signal,(next,percent)=>setPhase({phase:next,percent,n,total}));
    const small=await thumb(image,photo.width,photo.height);
    const added=await store.addVersion(currentProject.id,parentId,chosen,{jpeg:await bytes(image),width:photo.width,height:photo.height},{jpeg:await bytes(small),...thumbSize(photo.width,photo.height)});
    remember(added.version.imageId,image);remember(added.version.thumbId,small);
    list=[...list,added.version];currentProject=added.project;done++;
    setProject(added.project);setVersions(list);setCurrent(added.version.id);
    requestAnimationFrame(()=>result.current?.scrollIntoView?.({behavior:'smooth',block:'start'}));
   }
  }catch(error){
   if(error instanceof DOMException&&error.name==='AbortError')setStatus({kind:'text',key:'roomAiTestCancelled'});
   else if(error instanceof DesignStoreError)setStatus({kind:'store',code:error.code});
   else if(error instanceof TestAiError&&(error.code==='WRONG_CODE'||error.code==='NEED_CODE')){forgetCode();setHasCode(false);pending.current=()=>{void run(chosen,parent);};setAsk({kind:'code',wrong:error.code==='WRONG_CODE'});}
   else setStatus({kind:'problem',code:error instanceof TestAiError?error.code:'UNEXPECTED'});
   if(total>1&&done>0)setPartial({done,total});
  }finally{abort.current=null;setPhase(null);}
 };
 /** Photo and (for "my own style") 3+ letters first, then once per device the private code and the consent. */
 const start=(work:()=>void)=>{
  if(!ai||busy)return;
  if(!photo){setStatus({kind:'text',key:'designNeedPhoto'});return;}
  pending.current=work;
  if(!loadCode()){setAsk({kind:'code',wrong:false});return;}
  if(!hasTestConsent()){setAsk({kind:'consent'});return;}
  setAsk(null);work();
 };
 const make=()=>{
  if(ai&&!busy&&photo&&style===CUSTOM_STYLE&&custom.trim().length<MIN_CUSTOM){setStatus({kind:'text',key:'designCustomShort'});return;}
  const chosen=choice();start(()=>{void run(chosen,null);});
 };
 /** D98 one edit of `parent`: the result becomes its child. Region tools are composited inside our own mask. */
 const runEdit=async(request:EditRequest,parent:DesignVersion,mask:Uint8Array|null)=>{
  if(!ai||!photo||!project||abort.current)return;
  const controller=new AbortController();abort.current=controller;
  setStatus(null);setPartial(null);setAskDelete(null);setPhase({phase:'preparing',n:1,total:1});
  try{
   if(versions.length>=MAX_PROJECT_VERSIONS)throw new DesignStoreError('versions');
   const picture=await decode(await load(parent.imageId),photo.width,photo.height);
   const image=await ai.edit(picture,request,mask,controller.signal,(next,percent)=>setPhase({phase:next,percent,n:1,total:1}));
   let kept=image;
   if(mask){let answer:Pixels;try{answer=await decode(image,photo.width,photo.height);}catch{throw new TestAiError('RESULT');}kept=await preview(compositeInMask(picture,answer,mask));}
   const small=await thumb(kept,photo.width,photo.height);
   const added=await store.addVersion(project.id,parent.id,parent.choice,{jpeg:await bytes(kept),width:photo.width,height:photo.height},{jpeg:await bytes(small),...thumbSize(photo.width,photo.height)},{request,mask:mask?encodeMask(mask):null});
   remember(added.version.imageId,kept);remember(added.version.thumbId,small);
   setProject(added.project);setVersions(list=>[...list,added.version]);setCurrent(added.version.id);
   maskRef.current=null;setMaskTick(n=>n+1);
  }catch(error){
   if(error instanceof DOMException&&error.name==='AbortError')setStatus({kind:'text',key:'roomAiTestCancelled'});
   else if(error instanceof DesignStoreError)setStatus({kind:'store',code:error.code});
   else if(error instanceof TestAiError&&(error.code==='WRONG_CODE'||error.code==='NEED_CODE')){forgetCode();setHasCode(false);pending.current=()=>{void runEdit(request,parent,mask);};setAsk({kind:'code',wrong:error.code==='WRONG_CODE'});}
   else setStatus({kind:'problem',code:error instanceof TestAiError?error.code:'UNEXPECTED'});
  }finally{abort.current=null;setPhase(null);}
 };
 const runAgain=(v:DesignVersion)=>{
  if(v.action==='edit'&&v.edit&&photo){
   const parent=versions.find(o=>o.id===v.parentId),request=v.edit;if(!parent)return;
   let mask:Uint8Array|null=null;
   if(v.mask){try{mask=decodeMask(v.mask,photo.width*photo.height);}catch{setStatus({kind:'store',code:'damaged'});return;}}
   start(()=>{void runEdit(request,parent,mask);});return;
  }
  if(v.choice){const again=v.choice;start(()=>{void run(again,v);});}
 };
 const history=()=>{if(!photo)return null;if(!maskRef.current||maskRef.current.width!==photo.width||maskRef.current.height!==photo.height)maskRef.current=new MaskHistory(photo.width,photo.height);return maskRef.current;};
 // The marked share, counted again only when the mark changes (maskTick).
 const marked=useMemo(()=>{void maskTick;return maskRef.current?coverage(maskRef.current.mask):0;},[maskTick]);
 const applyEdit=()=>{
  if(!shown||busy)return;
  const request=draftRequest(draft,marked,shown.choice?.style??null);
  if(typeof request==='string'){setStatus({kind:'text',key:request});return;}
  const h=history(),mask=usesMask(draft)&&h?new Uint8Array(h.mask):null,parent=shown;
  start(()=>{void runEdit(request,parent,mask);});
 };
 /** D99 one tap → SAM 2 finds the surface in the shown version's picture → added to the mark as one undoable step. */
 const tapAt=async(point:Point,h:MaskHistory,version:DesignVersion)=>{
  if(!tap||!photo||tapRun.current||abort.current)return;
  const controller=new AbortController();tapRun.current=controller;setTapNote({kind:'busy'});
  try{
   const picture=await decode(await load(version.imageId),photo.width,photo.height);
   const selection=await tap(picture,point,controller.signal);if(controller.signal.aborted)return;
   if(!selection){setTapNote({kind:'nothing'});return;}
   h.apply({kind:'union',box:selection.box,data:selection.data});setMaskTick(n=>n+1);setTapNote({kind:'added'});
  }catch(error){
   if(controller.signal.aborted)return;
   if(error instanceof TestAiError&&(error.code==='WRONG_CODE'||error.code==='NEED_CODE')){forgetCode();setHasCode(false);setTapNote(null);pending.current=()=>{void tapAt(point,h,version);};setAsk({kind:'code',wrong:error.code==='WRONG_CODE'});}
   else setTapNote({kind:'problem',code:error instanceof TestAiError?error.code:'UNEXPECTED'});
  }finally{if(tapRun.current===controller)tapRun.current=null;}
 };
 useEffect(()=>()=>tapRun.current?.abort(),[]);
 // Batch 4: choosing a photo while the intro is open counts as having seen it.
 useEffect(()=>{if(photo&&intro){rememberIntro();setIntro(false);}},[photo,intro]);
 const acceptCode=(code:string)=>{saveCode(code);setHasCode(true);setAsk(null);if(!hasTestConsent()){setAsk({kind:'consent'});return;}pending.current?.();};
 const keep=async(share:boolean)=>{
  if(!shown||!photo)return;
  let blob:Blob;try{blob=await load(shown.imageId);}catch(e){setStatus({kind:'store',code:e instanceof DesignStoreError?e.code:'failed'});return;}
  setStatus({kind:'saved',outcome:await save(blob,photo,t('vizWatermark'),share,t('startDesignTitle'))});
 };
 const storeAct=async(work:()=>Promise<void>)=>{setStatus(null);try{await work();}catch(e){setStatus({kind:'store',code:e instanceof DesignStoreError?e.code:'failed'});}};
 const favourite=(v:DesignVersion)=>storeAct(async()=>{const next=await store.favouriteVersion(v.projectId,v.id,!v.favourite);setVersions(list=>list.map(o=>o.id===next.id?next:o));});
 const rate=(v:DesignVersion,next:Parameters<typeof store.setFeedback>[2])=>storeAct(async()=>{const saved=await store.setFeedback(v.projectId,v.id,next);setVersions(list=>list.map(o=>o.id===saved.id?saved:o));});
 const removeVersion=(v:DesignVersion)=>storeAct(async()=>{
  const after=await store.removeVersion(v.projectId,v.id);setAskDelete(null);setProject(after.project);setVersions(after.versions);
  const gone=images.current.get(v.imageId);if(gone){revoke(gone.url);images.current.delete(v.imageId);}
  setCurrent([...after.versions].filter(o=>o.action!=='photo').sort((a,b)=>b.number-a.number)[0]?.id??null);
 });
 const toggleElement=(id:string)=>setElements(list=>list.includes(id)?list.filter(e=>e!==id):list.length>=MAX_ELEMENTS?list:[...list,id]);
 const statusText=status?.kind==='problem'?t(`roomAiTestProblem_${status.code}`):status?.kind==='text'?t(status.key):status?.kind==='saved'?t(`vizSave_${status.outcome}`):status?.kind==='store'?t(`designStore_${status.code}`):null;
 const onePhase=phase?phase.phase==='uploading'?message(locale,'roomAiTestPhase_uploading',{percent:phase.percent??0}):t(`roomAiTestPhase_${phase.phase}`):null;
 const phaseText=phase&&onePhase?phase.total>1?message(locale,'designPictureOf',{n:phase.n,total:phase.total,phase:onePhase}):onePhase:null;
 // Same shape as the photo, and never taller than 70 % of the screen (the width shrinks instead, so nothing is distorted).
 const ratio=photo?photo.width/photo.height:1;
 const frame=full?{aspectRatio:`${ratio}`,width:`min(100vw, calc(100dvh * ${ratio.toFixed(4)} - 120px))`}:{aspectRatio:`${ratio}`,width:`min(100%, calc(70dvh * ${ratio.toFixed(4)}))`};
 const before=<img className="viz-canvas" src={photoUrl} alt={t('designPhotoAlt')}/>;
 const shownUrl=shown?urls.get(shown.imageId):undefined;
 const painting=editing&&usesMask(draft)&&!full,h=painting?history():null;
 const tapText=!tapNote?null:tapNote.kind==='busy'?t('roomAiTapping'):tapNote.kind==='added'?t('designEditTapAdded'):tapNote.kind==='problem'?t(`roomAiTestProblem_${tapNote.code}`):t('roomAiTapNothing');
 const after=shown&&shownUrl?<img className="viz-canvas design-fill" src={shownUrl} alt={message(locale,'designResultAlt',{style:versionText(shown)})} data-testid="design-image"/>:null;

 return <div className="section-body design-body">
  {onList&&<div className="design-project-bar">
   <button type="button" className="design-secondary" disabled={busy} onClick={onList}>{t('designMyDesigns')}</button>
   {project&&<p className="design-project-name" data-testid="design-project-name">{project.name}</p>}
  </div>}
  {intro&&<RedesignIntro locale={locale} onDone={()=>setIntro(false)} onChoosePhoto={()=>file.current?.click()}/>}
  {!ai&&<p className="design-off" data-testid="design-off">{t('designOff')}</p>}
  {!store.persistent&&<p className="design-help" data-testid="design-not-kept">{t('designNotKept')}</p>}
  <section className={dropping?'design-step design-dropping':'design-step'} aria-labelledby="design-step-photo" data-testid="design-photo-step"
   onDragOver={event=>{if(event.dataTransfer.types.includes('Files')){event.preventDefault();setDropping(true);}}} onDragLeave={()=>setDropping(false)} onDrop={drop}>
   <h2 id="design-step-photo"><span className="design-num" aria-hidden="true">1</span>{t('designStepPhoto')}</h2>
   <ul className="design-tips" aria-label={t('designTipsLabel')}>{(['designTip1','designTip2','designTip3'] as const).map(tip=><li key={tip}>{t(tip)}</li>)}</ul>
   <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" hidden data-testid="design-file" onChange={choose}/>
   {photo&&photoUrl&&!cropping&&<img className="design-thumb" src={photoUrl} alt={t('designPhotoAlt')}/>}
   {/* D100: turn or crop only before the first design; afterwards every version is tied to this photo. */}
   {photo&&photoUrl&&!project&&!busy&&(cropping
    ?<PhotoCrop locale={locale} url={photoUrl} width={photo.width} height={photo.height} onCancel={()=>setCropping(false)} onUse={rect=>{setCropping(false);void showPhoto(cropPixels(photo,rect),false);}}/>
    :<div className="design-actions design-photo-tools">
     <button type="button" className="design-secondary" onClick={()=>{void showPhoto(rotatePixels(photo,-1),false);}}>{t('designRotateLeft')}</button>
     <button type="button" className="design-secondary" onClick={()=>{void showPhoto(rotatePixels(photo,1),false);}}>{t('designRotateRight')}</button>
     <button type="button" className="design-secondary" onClick={()=>setCropping(true)}>{t('designCrop')}</button>
    </div>)}
   <button type="button" className={photo?'design-secondary design-wide':'primary-button design-wide'} disabled={busy} onClick={()=>file.current?.click()}><Icon name="photo"/>{photo?t('designPhotoChange'):t('designPhotoChoose')}</button>
   <p className="design-help design-drop-hint">{t('designPhotoDrop')}</p>
   {photoProblem&&<p role="alert" className="design-problem">{t(`designPhoto_${photoProblem}`)}</p>}
  </section>

  <section className="design-step" aria-labelledby="design-step-what">
   <h2 id="design-step-what"><span className="design-num" aria-hidden="true">2</span>{t('designStepWhat')}</h2>
   <fieldset className="design-modes"><legend className="visually-hidden">{t('designStepWhat')}</legend>
    {MODES.map(m=><label key={m.id} className="design-mode" data-choice={m.id}>
     <input type="radio" name="design-mode" checked={mode===m.id} onChange={()=>{setMode(m.id);setSpace(m.id==='garden'?'':SPACES[m.id][0]!.id);}}/>
     <span><strong>{pick(m.label,locale)}</strong><small>{pick(m.hint,locale)}</small></span>
    </label>)}
   </fieldset>
   {mode==='garden'
    ?<>
     <Chips name="design-space" legend={t('designGardenTypeLabel')} value={space||null} onChange={id=>setSpace(id??'')} options={[{id:null,text:t('designAny')},...SPACES.garden.map(s=>({id:s.id,text:pick(s.label,locale)}))]}/>
     <fieldset className="design-chips"><legend className="design-legend">{t('designElementsLabel')}</legend>
      {GARDEN_ELEMENTS.map(e=><label key={e.id} className="design-chip" data-choice={e.id}>
       <input type="checkbox" checked={elements.includes(e.id)} disabled={!elements.includes(e.id)&&elements.length>=MAX_ELEMENTS} onChange={()=>toggleElement(e.id)}/>
       <span>{pick(e.label,locale)}</span>
      </label>)}
      {elements.length>=MAX_ELEMENTS&&<p className="design-help design-full-row">{t('designElementsMax')}</p>}
     </fieldset>
     <Chips name="design-maintenance" legend={t('designMaintenanceLabel')} value={maintenance} onChange={setMaintenance} options={[{id:null,text:t('designAny')},...MAINTENANCE.map(m=>({id:m.id,text:pick(m.label,locale)}))]}/>
    </>
    :<Chips name="design-space" legend={t('designSpaceLabel')} value={space} onChange={id=>{if(id)setSpace(id);}} options={SPACES[mode].map(s=>({id:s.id,text:pick(s.label,locale)}))}/>}
  </section>

  <section className="design-step" aria-labelledby="design-step-style">
   <h2 id="design-step-style"><span className="design-num" aria-hidden="true">3</span>{t('designStepStyle')}</h2>
   <Chips name="design-style" legend={t('designStepStyle')} hideLegend value={style} onChange={id=>{if(id)setStyle(id);}} options={[...STYLES.map(s=>({id:s.id,text:pick(s.label,locale)})),{id:CUSTOM_STYLE,text:t('designStyleCustom')}]}/>
   {chosenStyle&&<p className="design-help" data-testid="design-style-description">{pick(chosenStyle.description,locale)}</p>}
   {style===CUSTOM_STYLE&&<label className="design-note-field">{t('designCustomLabel')}
    <textarea rows={3} maxLength={MAX_CUSTOM} value={custom} onChange={event=>setCustom(event.target.value.slice(0,MAX_CUSTOM))}/>
    <small>{t('designCustomHint')}</small>
   </label>}
  </section>

  <section className="design-step" aria-labelledby="design-step-mood">
   <h2 id="design-step-mood"><span className="design-num" aria-hidden="true">4</span>{t('designStepMood')}</h2>
   <Chips name="design-mood" legend={t('designMoodLabel')} value={mood} onChange={setMood} options={[{id:null,text:t('designAny')},...MOODS.map(m=>({id:m.id,text:pick(m.label,locale)}))]}/>
   <Chips name="design-palette" legend={t('designPaletteLabel')} value={palette} onChange={setPalette} options={[{id:null,text:t('designAny')},...PALETTES.map(p=>({id:p.id,text:pick(p.label,locale)}))]}
    render={id=>{const colours=PALETTES.find(p=>p.id===id)?.colours;return colours?<span className="design-swatches" aria-hidden="true">{colours.map(c=><i key={c} style={{background:c}}/>)}</span>:null;}}/>
  </section>

  <section className="design-step" aria-labelledby="design-step-change">
   <h2 id="design-step-change"><span className="design-num" aria-hidden="true">5</span>{t('designStepChange')}</h2>
   <fieldset className="design-modes"><legend className="visually-hidden">{t('designStepChange')}</legend>
    {STRICTNESS.map(s=><label key={s.id} className="design-mode" data-choice={s.id}>
     <input type="radio" name="design-strictness" checked={strictness===s.id} onChange={()=>setStrictness(s.id)}/>
     <span><strong>{pick(s.label,locale)}</strong><small>{pick(s.hint,locale)}</small></span>
    </label>)}
   </fieldset>
  </section>

  <div className="design-make">
   <Chips name="design-count" legend={t('designCountLabel')} value={String(count)} onChange={id=>{if(id)setCount(Number(id));}} options={Array.from({length:MAX_COUNT},(_,i)=>({id:String(i+1),text:String(i+1)}))}/>
   {ai&&<p className="design-help">{count>1?message(locale,'designCountCost',{n:count}):t('designCost')}</p>}
   {busy
    ?<button type="button" className="design-secondary design-wide" onClick={()=>abort.current?.abort()}>{t('designCancel')}</button>
    :<button type="button" className="primary-button design-wide" disabled={!ai} onClick={make}>{designs.length?t('designMakeAnother'):t('designMake')}</button>}
   {phaseText&&<p role="status" className="design-status" data-testid="design-status">{phaseText}</p>}
   {statusText&&<p role={status?.kind==='problem'||status?.kind==='store'?'alert':'status'} className="design-status" data-testid="design-note">{statusText}</p>}
   {partial&&<p role="status" className="design-status" data-testid="design-partial">{message(locale,'designPartial',partial)}</p>}
   {ai&&hasCode&&!busy&&<button type="button" className="design-link" onClick={()=>{forgetCode();setHasCode(false);setStatus({kind:'text',key:'roomAiTestForgotten'});}}>{t('roomAiTestForget')}</button>}
  </div>

  {shown&&photo&&<section ref={result} className="design-step design-result" aria-labelledby="design-result-title" data-testid="design-result">
   <h2 id="design-result-title">{t('designResultTitle')}</h2>
   {!painting&&<fieldset className="design-chips"><legend className="visually-hidden">{t('designViewLabel')}</legend>
    {(['slider','side'] as const).map(v=><label key={v} className="design-chip"><input type="radio" name="design-view" checked={view===v} onChange={()=>setView(v)}/><span>{t(v==='slider'?'designViewSlider':'designViewSide')}</span></label>)}
    <button type="button" className="design-secondary" onClick={()=>setFull(true)}>{t('designFull')}</button>
   </fieldset>}
   <div className={full?'design-fullscreen':undefined} role={full?'dialog':undefined} aria-modal={full||undefined} aria-label={full?t('designResultTitle'):undefined} data-testid={full?'design-fullscreen':undefined}>
    {full&&<button type="button" className="design-secondary design-full-close" onClick={()=>setFull(false)}><Icon name="close"/>{t('designFullClose')}</button>}
    {painting&&shownUrl&&h
     ?<MaskPainter imageUrl={shownUrl} alt={message(locale,'designResultAlt',{style:versionText(shown)})} width={photo.width} height={photo.height} history={h} tool={paint} size={brushSize} frame={frame} onChange={()=>setMaskTick(n=>n+1)}
      onTap={tap&&h?point=>{const version=shown;start(()=>{void tapAt(point,h,version);});}:undefined}/>
     :view==='slider'
     ?<div className="design-frame" style={frame}>
      <CompareSlider testId="design-compare" style={{width:'100%',height:'100%'}} steps={DESIGN_STEPS} label={t('vizDivider')} leftLabel={t('vizBefore')} rightLabel={t('vizAfter')} left={before} right={after}/>
     </div>
     :<div className="design-side" data-testid="design-side">
      {[[before,t('vizBefore')],[after,t('vizAfter')]].map(([image,label],i)=><figure key={i} className="design-side-item"><div className="design-frame" style={{aspectRatio:`${ratio}`,width:'100%'}}>{image}</div><figcaption>{label}</figcaption></figure>)}
     </div>}
   </div>
   <div className="design-actions">
    <button type="button" className="primary-button" onClick={()=>{void keep(false);}}>{t('vizSave')}</button>
    {canShare&&<button type="button" className="design-secondary" onClick={()=>{void keep(true);}}>{t('vizShare')}</button>}
    <button type="button" className="design-secondary" disabled={!ai||busy} title={t('designRunAgainHint')} onClick={()=>runAgain(shown)}>{t('designRunAgain')}</button>
    <button type="button" className="design-secondary" aria-pressed={shown.favourite} disabled={busy} onClick={()=>{void favourite(shown);}}><Icon name="star"/>{t('designVersionFavourite')}</button>
    <button type="button" className="design-secondary" disabled={busy} onClick={()=>setAskDelete(shown.id)}>{t('designVersionDelete')}</button>
   </div>
   <ResultFeedback locale={locale} feedback={shown.feedback} disabled={busy} onChange={next=>{void rate(shown,next);}}/>
   <button type="button" className="design-secondary design-wide" aria-expanded={editing} aria-controls="design-edit" disabled={!ai} onClick={()=>{setEditing(open=>!open);setFull(false);}}>{t('designEditTitle')}</button>
   {editing&&<div id="design-edit" className="design-edit" data-testid="design-edit">
    <Chips name="design-edit-tool" legend={t('designEditToolLabel')} value={draft.tool} onChange={id=>{if(id)setDraft(d=>({...d,tool:id}));}} options={EDIT_TOOLS.map(x=>({id:x.id,text:pick(x.label,locale)}))}/>
    <p className="design-help" data-testid="design-edit-hint">{pick(EDIT_TOOLS.find(x=>x.id===draft.tool)!.hint,locale)}</p>
    <EditOptions locale={locale} draft={draft} set={patch=>setDraft(d=>({...d,...patch}))}/>
    {painting&&h&&<PaintBar locale={locale} tool={paint} size={brushSize} cover={marked} canUndo={h.canUndo} canTap={!!tap} tapNote={tapText} onTool={next=>{setPaint(next);setTapNote(null);}} onSize={setBrushSize}
     onUndo={()=>{h.undo();setMaskTick(n=>n+1);}} onClear={()=>{h.apply({kind:'clear'});setMaskTick(n=>n+1);}} onInvert={()=>{h.apply({kind:'invert'});setMaskTick(n=>n+1);}}/>}
    {busy
     ?<button type="button" className="design-secondary design-wide" onClick={()=>abort.current?.abort()}>{t('designCancel')}</button>
     :<button type="button" className="primary-button design-wide" disabled={!ai} onClick={applyEdit}>{t('designEditApply')}</button>}
    <p className="design-help">{t('designEditNote')}</p>
   </div>}
   {askDelete===shown.id&&<div className="design-inline" role="group" aria-label={t('designVersionDelete')}>
    <p>{message(locale,'designVersionDeleteAsk',{label:versionLabel(shown)})}</p>
    <button type="button" className="primary-button design-danger" onClick={()=>{void removeVersion(shown);}}>{t('designDeleteYes')}</button>
    <button type="button" className="design-secondary" onClick={()=>setAskDelete(null)}>{t('designKeep')}</button>
   </div>}
   <fieldset className="design-tree" data-testid="design-tree"><legend className="design-legend">{t('designVersions')}</legend>
    {treeOrder(versions).map(({version:v,depth})=>{
     const small=urls.get(v.thumbId),picture=small?<img src={small} alt=""/>:<span className="design-tree-blank" aria-hidden="true"/>;
     return v.action==='photo'
      ?<div key={v.id} className="design-tree-row" style={{paddingInlineStart:`${depth*18}px`}}>{picture}<span>{t('designPhotoAlt')}</span></div>
      :<label key={v.id} className="design-tree-row" style={{paddingInlineStart:`${depth*18}px`}}>
       <input type="radio" name="design-version" checked={shown.id===v.id} disabled={busy} onChange={()=>{setCurrent(v.id);setAskDelete(null);}}/>{picture}
       <span>{v.favourite?`${versionLabel(v)} · ${t('designFavourite')}`:versionLabel(v)}</span>
      </label>;
    })}
   </fieldset>
   <p className="design-help">{t('designIdeaNote')}</p>
   {store.persistent&&<p className="design-help">{t('designKeptNote')}</p>}
  </section>}

  {ask?.kind==='code'&&<AiCodePrompt locale={locale} wrong={ask.wrong} onUse={acceptCode} onCancel={()=>setAsk(null)}/>}
  {ask?.kind==='consent'&&<AiConsent locale={locale} mode="redesign" onAgree={()=>{giveTestConsent();setAsk(null);pending.current?.();}} onCancel={()=>setAsk(null)}/>}
 </div>;
}
