import {Capacitor} from '@capacitor/core';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {ChangeEvent,ReactNode} from 'react';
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
import {preparePhoto} from '../visualizer/photo-prep';
import type {PhotoLimits,Pixels,PhotoProblem} from '../visualizer/photo-prep';
import {canShareImages,encodeResult,saveResult,shareResult} from '../visualizer/result-export';
import type {SaveOutcome} from '../visualizer/result-export';
import {forgetCode,giveTestConsent,hasTestConsent,loadCode,saveCode,testModeConfig} from '../visualizer/test-mode';
import {TestAiError,xhrTransport} from '../visualizer/test-surface';
import type {TestAiProblem,TestPhase} from '../visualizer/test-surface';
import {CUSTOM_STYLE,GARDEN_ELEMENTS,MAINTENANCE,MAX_CUSTOM,MAX_ELEMENTS,MAX_PHOTO_MB,MIN_CUSTOM,MIN_SHORT_EDGE,MODES,MOODS,PALETTES,PHOTO_TYPES,pick,SPACES,STRICTNESS,STYLES} from './catalogue';
import type {DesignMode,Strictness} from './catalogue';
import {createRedesignAi} from './redesign-client';
import type {DesignChoice,RedesignAi} from './redesign-client';

/**
 * D95 AI Redesign, the third section of the start screen: one photo (a room, the outside of a building or a garden), a
 * few clear choices, then one AI picture per tap of "Make design", shown before/after over the same frame. Works only
 * in AI test mode (owner's private code, consent first); without it the choices are visible but nothing can be sent.
 * Versions live only in this screen's memory (at most 6); nothing is uploaded except on "Make design".
 */
export function RedesignPage({onHome}:{onHome():void}){
 const ui=useUi(),t=(key:MessageKey)=>message(ui.locale,key as 'brandName'); // plain keys only
 const ai=useMemo(()=>{
  const config=testModeConfig(import.meta.env,Capacitor.isNativePlatform(),location.origin);
  return config?createRedesignAi({base:config.base,jpeg:scaledJpeg,transport:xhrTransport,code:loadCode}):null;
 },[]);
 return <main className="section-page design-page" data-section="redesign">
  <header className="section-bar">
   <button type="button" className="home-button" aria-label={t('homeBackLabel')} onClick={onHome}><Icon name="home"/><span>{t('homeBack')}</span></button>
   <h1>{t('startDesignTitle')}</h1>
   <LanguageToggle/>
  </header>
  <RedesignView locale={ui.locale} ai={ai}/>
 </main>;
}

type Version={readonly id:number;readonly url:string;readonly blob:Blob;readonly style:string};
type Note={kind:'problem';code:TestAiProblem}|{kind:'text';key:MessageKey}|{kind:'saved';outcome:SaveOutcome};
type DesignPhotoProblem=PhotoProblem|'shape';
export const MAX_VERSIONS=6;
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
 /** Replaced in unit tests (jsdom has no canvas). */
 readonly prepare?:(file:File,limits:PhotoLimits)=>Promise<Pixels>;
 readonly preview?:(pixels:Pixels)=>Promise<Blob>;
 readonly save?:typeof saveVersion;
 readonly canShare?:boolean;
}

function Chips<T extends string>({name,legend,hideLegend=false,value,options,onChange,render}:{name:string;legend:string;hideLegend?:boolean;value:T|null;options:readonly {readonly id:T|null;readonly text:string}[];onChange(value:T|null):void;render?(id:T|null):ReactNode}){
 return <fieldset className="design-chips"><legend className={hideLegend?'visually-hidden':'design-legend'}>{legend}</legend>
  {options.map(option=><label key={option.id??'any'} className="design-chip" data-choice={option.id??'any'}>
   <input type="radio" name={name} checked={value===option.id} onChange={()=>onChange(option.id)}/>
   <span>{render?.(option.id)}{option.text}</span>
  </label>)}
 </fieldset>;
}

export function RedesignView({locale,ai,prepare=preparePhoto,preview=pixels=>encodeResult(pixels,'image/jpeg'),save=saveVersion,canShare=canShareImages()}:RedesignViewProps){
 const t=(key:MessageKey)=>message(locale,key as 'brandName'); // plain keys only
 const [photo,setPhoto]=useState<Pixels|null>(null),[photoUrl,setPhotoUrl]=useState(''),[photoProblem,setPhotoProblem]=useState<DesignPhotoProblem|null>(null);
 const [mode,setMode]=useState<DesignMode>('interior'),[space,setSpace]=useState('living'),[style,setStyle]=useState('modern'),[custom,setCustom]=useState('');
 const [mood,setMood]=useState<string|null>(null),[palette,setPalette]=useState<string|null>(null),[strictness,setStrictness]=useState<Strictness>('strict');
 const [elements,setElements]=useState<readonly string[]>([]),[maintenance,setMaintenance]=useState<string|null>(null);
 const [phase,setPhase]=useState<{phase:TestPhase;percent?:number|undefined}|null>(null),[status,setStatus]=useState<Note|null>(null);
 const [ask,setAsk]=useState<{kind:'code';wrong:boolean}|{kind:'consent'}|null>(null),[hasCode,setHasCode]=useState(()=>!!loadCode());
 const [versions,setVersions]=useState<readonly Version[]>([]),[current,setCurrent]=useState<number|null>(null);
 const [view,setView]=useState<'slider'|'side'>('slider'),[full,setFull]=useState(false);
 const file=useRef<HTMLInputElement>(null),abort=useRef<AbortController|null>(null),versionsRef=useRef<readonly Version[]>([]),seq=useRef(0),photoUrlRef=useRef(''),result=useRef<HTMLElement>(null);
 useEffect(()=>()=>{abort.current?.abort();for(const v of versionsRef.current)revoke(v.url);revoke(photoUrlRef.current);},[]);
 useEffect(()=>{if(!full)return;const key=(event:KeyboardEvent)=>{if(event.key==='Escape')setFull(false);};window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);},[full]);
 const busy=phase!==null,shown=versions.find(v=>v.id===current)??versions.at(-1)??null;
 const styleText=(id:string)=>id===CUSTOM_STYLE?t('designStyleCustom'):pick(STYLES.find(s=>s.id===id)?.label??['',''],locale);
 const chosenStyle=STYLES.find(s=>s.id===style);
 const clearVersions=()=>{for(const v of versionsRef.current)revoke(v.url);versionsRef.current=[];setVersions([]);setCurrent(null);};

 const choose=async(event:ChangeEvent<HTMLInputElement>)=>{
  const picked=event.target.files?.[0];event.target.value='';if(!picked||busy)return;
  setPhotoProblem(null);setStatus(null);
  const early=designFileProblem(picked);if(early){setPhotoProblem(early);return;}
  try{
   // A HEIC file without a type is given one, so the decoder is at least tried (Chrome usually cannot open HEIC).
   const typed=picked.type?picked:new File([picked],picked.name,{type:'image/heic'});
   const pixels=await prepare(typed,LIMITS);
   if(!aiSize(pixels.width,pixels.height)){setPhotoProblem('shape');return;}
   const url=objectUrl(await preview(pixels));
   revoke(photoUrlRef.current);photoUrlRef.current=url;clearVersions();setPhoto(pixels);setPhotoUrl(url);
  }catch(error){
   const code=error instanceof Error?error.message:'';setPhotoProblem(code==='type'||code==='size'||code==='small'?code:'decode');
  }
 };
 const addVersion=(blob:Blob,styleId:string)=>{
  const list=[...versionsRef.current,{id:++seq.current,url:objectUrl(blob),blob,style:styleId}];
  for(const dropped of list.splice(0,Math.max(0,list.length-MAX_VERSIONS)))revoke(dropped.url);
  versionsRef.current=list;setVersions(list);setCurrent(seq.current);
  requestAnimationFrame(()=>result.current?.scrollIntoView?.({behavior:'smooth',block:'start'}));
 };
 const choice=():DesignChoice=>({mode,space,style,custom:style===CUSTOM_STYLE?custom.trim():'',mood,palette,strictness,elements:mode==='garden'?elements:[],maintenance:mode==='garden'?maintenance:null});
 const run=async()=>{
  if(!ai||!photo||abort.current)return;
  const controller=new AbortController(),chosen=choice();abort.current=controller;
  setStatus(null);setPhase({phase:'preparing'});
  try{addVersion(await ai.design(photo,chosen,controller.signal,(next,percent)=>setPhase({phase:next,percent})),chosen.style);}
  catch(error){
   if(error instanceof DOMException&&error.name==='AbortError')setStatus({kind:'text',key:'roomAiTestCancelled'});
   else if(error instanceof TestAiError&&(error.code==='WRONG_CODE'||error.code==='NEED_CODE')){forgetCode();setHasCode(false);setAsk({kind:'code',wrong:error.code==='WRONG_CODE'});}
   else setStatus({kind:'problem',code:error instanceof TestAiError?error.code:'UNEXPECTED'});
  }finally{abort.current=null;setPhase(null);}
 };
 /** Make design: photo and (for "my own style") 3+ letters first, then once per device the private code and the consent. */
 const make=()=>{
  if(!ai||busy)return;
  if(!photo){setStatus({kind:'text',key:'designNeedPhoto'});return;}
  if(style===CUSTOM_STYLE&&custom.trim().length<MIN_CUSTOM){setStatus({kind:'text',key:'designCustomShort'});return;}
  if(!loadCode()){setAsk({kind:'code',wrong:false});return;}
  if(!hasTestConsent()){setAsk({kind:'consent'});return;}
  setAsk(null);void run();
 };
 const acceptCode=(code:string)=>{saveCode(code);setHasCode(true);setAsk(null);if(!hasTestConsent()){setAsk({kind:'consent'});return;}void run();};
 const keep=async(share:boolean)=>{
  if(!shown||!photo)return;
  setStatus({kind:'saved',outcome:await save(shown.blob,photo,t('vizWatermark'),share,t('startDesignTitle'))});
 };
 const toggleElement=(id:string)=>setElements(list=>list.includes(id)?list.filter(e=>e!==id):list.length>=MAX_ELEMENTS?list:[...list,id]);
 const statusText=status?.kind==='problem'?t(`roomAiTestProblem_${status.code}`):status?.kind==='text'?t(status.key):status?.kind==='saved'?t(`vizSave_${status.outcome}`):null;
 const phaseText=phase?phase.phase==='uploading'?message(locale,'roomAiTestPhase_uploading',{percent:phase.percent??0}):t(`roomAiTestPhase_${phase.phase}`):null;
 // Same shape as the photo, and never taller than 70 % of the screen (the width shrinks instead, so nothing is distorted).
 const ratio=photo?photo.width/photo.height:1;
 const frame=full?{aspectRatio:`${ratio}`,width:`min(100vw, calc(100dvh * ${ratio.toFixed(4)} - 120px))`}:{aspectRatio:`${ratio}`,width:`min(100%, calc(70dvh * ${ratio.toFixed(4)}))`};
 const before=<img className="viz-canvas" src={photoUrl} alt={t('designPhotoAlt')}/>;
 const after=shown?<img className="viz-canvas design-fill" src={shown.url} alt={message(locale,'designResultAlt',{style:styleText(shown.style)})} data-testid="design-image"/>:null;

 return <div className="section-body design-body">
  {!ai&&<p className="design-off" data-testid="design-off">{t('designOff')}</p>}
  <section className="design-step" aria-labelledby="design-step-photo">
   <h2 id="design-step-photo"><span className="design-num" aria-hidden="true">1</span>{t('designStepPhoto')}</h2>
   <ul className="design-tips" aria-label={t('designTipsLabel')}>{(['designTip1','designTip2','designTip3'] as const).map(tip=><li key={tip}>{t(tip)}</li>)}</ul>
   <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" hidden data-testid="design-file" onChange={event=>{void choose(event);}}/>
   {photo&&photoUrl&&<img className="design-thumb" src={photoUrl} alt={t('designPhotoAlt')}/>}
   <button type="button" className={photo?'design-secondary design-wide':'primary-button design-wide'} disabled={busy} onClick={()=>file.current?.click()}><Icon name="photo"/>{photo?t('designPhotoChange'):t('designPhotoChoose')}</button>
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
   {ai&&<p className="design-help">{t('designCost')}</p>}
   {busy
    ?<button type="button" className="design-secondary design-wide" onClick={()=>abort.current?.abort()}>{t('designCancel')}</button>
    :<button type="button" className="primary-button design-wide" disabled={!ai} onClick={make}>{versions.length?t('designMakeAnother'):t('designMake')}</button>}
   {phaseText&&<p role="status" className="design-status" data-testid="design-status">{phaseText}</p>}
   {statusText&&<p role={status?.kind==='problem'?'alert':'status'} className="design-status" data-testid="design-note">{statusText}</p>}
   {ai&&hasCode&&!busy&&<button type="button" className="design-link" onClick={()=>{forgetCode();setHasCode(false);setStatus({kind:'text',key:'roomAiTestForgotten'});}}>{t('roomAiTestForget')}</button>}
  </div>

  {shown&&photo&&<section ref={result} className="design-step design-result" aria-labelledby="design-result-title" data-testid="design-result">
   <h2 id="design-result-title">{t('designResultTitle')}</h2>
   <fieldset className="design-chips"><legend className="visually-hidden">{t('designViewLabel')}</legend>
    {(['slider','side'] as const).map(v=><label key={v} className="design-chip"><input type="radio" name="design-view" checked={view===v} onChange={()=>setView(v)}/><span>{t(v==='slider'?'designViewSlider':'designViewSide')}</span></label>)}
    <button type="button" className="design-secondary" onClick={()=>setFull(true)}>{t('designFull')}</button>
   </fieldset>
   <div className={full?'design-fullscreen':undefined} role={full?'dialog':undefined} aria-modal={full||undefined} aria-label={full?t('designResultTitle'):undefined} data-testid={full?'design-fullscreen':undefined}>
    {full&&<button type="button" className="design-secondary design-full-close" onClick={()=>setFull(false)}><Icon name="close"/>{t('designFullClose')}</button>}
    {view==='slider'
     ?<div className="design-frame" style={frame}>
      <CompareSlider testId="design-compare" style={{width:'100%',height:'100%'}} steps={DESIGN_STEPS} label={t('vizDivider')} leftLabel={t('vizBefore')} rightLabel={t('vizAfter')} left={before} right={after}/>
     </div>
     :<div className="design-side" data-testid="design-side">
      {[[before,t('vizBefore')],[after,t('vizAfter')]].map(([image,label],i)=><figure key={i} className="design-side-item"><div className="design-frame" style={{aspectRatio:`${ratio}`,width:'100%'}}>{image}</div><figcaption>{label}</figcaption></figure>)}
     </div>}
   </div>
   {versions.length>1&&<fieldset className="design-chips"><legend className="design-legend">{t('designVersions')}</legend>
    {versions.map((v,i)=><label key={v.id} className="design-chip"><input type="radio" name="design-version" checked={shown.id===v.id} onChange={()=>setCurrent(v.id)}/><span>{message(locale,'designVersion',{n:i+1,style:styleText(v.style)})}</span></label>)}
   </fieldset>}
   <div className="design-actions">
    <button type="button" className="primary-button" onClick={()=>{void keep(false);}}>{t('vizSave')}</button>
    {canShare&&<button type="button" className="design-secondary" onClick={()=>{void keep(true);}}>{t('vizShare')}</button>}
   </div>
   <p className="design-help">{t('designIdeaNote')}</p>
   <p className="design-help">{t('designKeptNote')}</p>
  </section>}

  {ask?.kind==='code'&&<AiCodePrompt locale={locale} wrong={ask.wrong} onUse={acceptCode} onCancel={()=>setAsk(null)}/>}
  {ask?.kind==='consent'&&<AiConsent locale={locale} mode="redesign" onAgree={()=>{giveTestConsent();setAsk(null);void run();}} onCancel={()=>setAsk(null)}/>}
 </div>;
}
