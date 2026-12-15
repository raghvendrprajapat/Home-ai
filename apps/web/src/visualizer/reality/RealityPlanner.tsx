import {useEffect,useMemo,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import {message} from '../../i18n/messages';
import type {Locale,MessageArgs,MessageKey} from '../../i18n/messages';
import {TARGETS} from '../layers';
import type {LayerChange,Target} from '../layers';
import {TestAiError} from '../test-surface';
import {forgetCode} from '../test-mode';
import {addChange,changesFromLayers,editChange,MAX_CHANGES,mergeProposals,planned} from './changes';
import type {ChangeEdit,PlanChange} from './changes';
import {review} from './feasibility';
import type {Warning} from './feasibility';
import {enforce,guideBasis} from './guide';
import type {GuideTask} from './guide';
import {areaOf,EMPTY_SIZE,fits,measureOf,fromFeetInches,fromMetres,sqFt,sqM,toFeetInches,toMetres} from './measure';
import type {ChangeSize,Length,MeasureSource,Unit} from './measure';
import {CHANGE_KINDS,PHASES,RULES} from './model';
import type {ChangeKind} from './model';
import {ALTERNATIVES,chosenAlternative,TIERS,tierPlan} from './options';
import type {Tier} from './options';
import {emptyPlan} from './plan-record';
import type {PlanRecord} from './plan-record';
import {progress,progressItems} from './progress';
import {guidePayload} from './reality-client';
import type {PlanAi} from './reality-client';

/**
 * D109 "Make this design a reality": seven short screens inside the Visualizer dialog. Works without AI (change list,
 * sizes, areas, checks, budget options, progress); with AI test mode it can also find changes, read an inspiration
 * photo and write the guide. Every AI answer is checked again here (enforce) before it is shown. The plan is handed to
 * `onSave` (saved on the device with the room session); nothing here uploads anything unless the customer taps an AI
 * button and the access code and consent are in place (`withAccess`).
 */
export interface DesignChoice {readonly id:string|null;readonly label:string;readonly url:string;readonly changes:readonly LayerChange[]|null}
type Section='design'|'changes'|'measure'|'options'|'guide'|'materials'|'progress';
const SECTIONS:readonly Section[]=['design','changes','measure','options','guide','materials','progress'];
type AiTask='analyse'|'inspiration'|'guide';
type AiNote={kind:'busy';task:AiTask}|{kind:'found';count:number}|{kind:'problem';text:string}|{kind:'guide-none'}|null;

const visualizerIds=(layers:readonly LayerChange[]):PlanChange[]=>{let n=0;return changesFromLayers(layers,()=>`v${++n}`);};
const newId=()=>`c${crypto.randomUUID().replaceAll('-','').slice(0,12)}`;
/** A fresh change list for a design: its own Visualizer changes, plus the customer's own additions (AI guesses belonged to the old design). */
export function changesForDesign(design:DesignChoice|undefined,current:readonly PlanChange[]):PlanChange[]{
 const mine=current.filter(c=>c.source==='customer');
 return [...visualizerIds(design?.changes??[]),...mine].slice(0,MAX_CHANGES);
}

export function RealityPlanner({locale,beforeUrl,designs,initial,ai,withAccess,beforeJpeg,designJpeg,inspirationJpeg,onSave,saveNote,onClose}:{
 locale:Locale;beforeUrl:string;designs:readonly DesignChoice[];initial:PlanRecord|null;ai:PlanAi|null;
 withAccess(run:()=>void):void;beforeJpeg():Promise<Blob>;designJpeg(id:string|null):Promise<Blob>;inspirationJpeg(file:File):Promise<Uint8Array>;
 onSave(plan:PlanRecord):void;saveNote:'saved'|'failed'|null;onClose():void;
}):ReactNode{
 const t=<K extends MessageKey>(key:K,...args:MessageArgs<K>)=>message(locale,key,...args);
 const tx=(key:string,values?:Record<string,string|number>)=>message(locale,key as MessageKey,...([values] as unknown as MessageArgs<MessageKey>));
 const [plan,setPlan]=useState<PlanRecord>(()=>initial??emptyPlan(designs.at(-1)?.id??null,changesForDesign(designs.at(-1),[]),Date.now()));
 const [section,setSection]=useState<Section>('design'),[note,setNote]=useState<AiNote>(null),[designNote,setDesignNote]=useState(false);
 const [addKind,setAddKind]=useState<ChangeKind>('paint'),[inspirationUrl,setInspirationUrl]=useState<string|null>(null);
 const run=useRef<AbortController|null>(null),heading=useRef<HTMLHeadingElement>(null),first=useRef(true);
 const design=designs.find(d=>d.id===plan.optionId)??designs.at(-1);
 const update=(change:(p:PlanRecord)=>PlanRecord)=>setPlan(p=>({...change(p),updatedAt:Date.now()}));
 const saveRef=useRef(onSave);saveRef.current=onSave;
 useEffect(()=>{if(first.current){first.current=false;return;}saveRef.current(plan);},[plan]);
 useEffect(()=>()=>run.current?.abort(),[]);
 useEffect(()=>{if(!plan.inspiration){setInspirationUrl(null);return;}const url=URL.createObjectURL(new Blob([plan.inspiration.jpeg as Uint8Array<ArrayBuffer>],{type:'image/jpeg'}));setInspirationUrl(url);return()=>URL.revokeObjectURL(url);},[plan.inspiration]);
 useEffect(()=>{heading.current?.focus({preventScroll:true});},[section]);

 const kindName=(k:ChangeKind)=>tx(`dr_kind_${k}`);
 const changeName=(c:Pick<PlanChange,'kind'|'target'>)=>`${kindName(c.kind)} · ${tx(`roomAiSurface_${c.target}`)}`;
 const byId=useMemo(()=>new Map(plan.changes.map(c=>[c.id,c])),[plan.changes]);
 const warnings=useMemo(()=>review(plan.changes,plan.room,plan.sizes,plan.notes),[plan.changes,plan.room,plan.sizes,plan.notes]);
 const guide=useMemo(()=>plan.guide?enforce(plan.guide,plan.changes):null,[plan.guide,plan.changes]);
 const items=useMemo(()=>progressItems(plan.changes,guide),[plan.changes,guide]),done=progress(items,plan.ticks);
 const confirmed=planned(plan.changes),lang=locale;

 const problem=(error:unknown)=>{
  if(error instanceof DOMException&&error.name==='AbortError'){setNote(null);return;}
  const code=error instanceof TestAiError?error.code:'UNEXPECTED';
  if(code==='WRONG_CODE')forgetCode();
  setNote({kind:'problem',text:tx(`roomAiTestProblem_${code}`)});
 };
 const startAi=(task:AiTask,work:(signal:AbortSignal)=>Promise<void>)=>{
  if(!ai||run.current)return;
  withAccess(()=>{
   const controller=new AbortController();run.current=controller;setNote({kind:'busy',task});
   work(controller.signal).catch(problem).finally(()=>{if(run.current===controller)run.current=null;});
  });
 };
 const findChanges=()=>startAi('analyse',async signal=>{
  const [before,after]=await Promise.all([beforeJpeg(),designJpeg(design?.id??null)]);
  const known=plan.changes.filter(c=>c.state!=='removed');
  const answer=await ai!.analyse(before,after,known,lang,signal);
  if(signal.aborted)return;
  update(p=>({...p,changes:mergeProposals(p.changes,answer.proposals,newId),notes:answer.notes}));
  const added=answer.proposals.length;setNote(added?{kind:'found',count:added}:{kind:'found',count:0});
 });
 const readInspiration=()=>startAi('inspiration',async signal=>{
  if(!plan.inspiration)return;
  const reading=await ai!.inspiration(new Blob([plan.inspiration.jpeg as Uint8Array<ArrayBuffer>],{type:'image/jpeg'}),lang,signal);
  if(signal.aborted)return;
  update(p=>p.inspiration?{...p,inspiration:{...p.inspiration,reading}}:p);setNote(null);
 });
 const makeGuide=()=>startAi('guide',async signal=>{
  const made=await ai!.guide(guidePayload(plan.changes,plan.room,plan.sizes,plan.tier,plan.choices),lang,signal);
  if(signal.aborted)return;
  if(!made){setNote({kind:'guide-none'});return;}
  update(p=>({...p,guide:{...made,basis:guideBasis(p.changes)}}));setNote(null);
 });
 const cancelAi=()=>{run.current?.abort();run.current=null;setNote(null);};

 const chooseDesign=(id:string)=>{
  const next=designs.find(d=>(d.id??'')===id);if(!next)return;
  update(p=>({...p,optionId:next.id,changes:changesForDesign(next,p.changes),notes:[],guide:null}));setDesignNote(true);
 };
 const edit=(id:string,change:ChangeEdit)=>update(p=>({...p,changes:editChange(p.changes,id,change)}));
 const setSize=(id:string,change:Partial<ChangeSize>)=>update(p=>({...p,sizes:{...p.sizes,[id]:{...(p.sizes[id]??EMPTY_SIZE),...change}}}));
 const source:MeasureSource=[plan.room.length,plan.room.width,plan.room.height].find(Boolean)?.source??'customer';
 const setSource=(s:MeasureSource)=>update(p=>{
  const re=(l:Length|null)=>l?{...l,source:s}:null;
  const sizes=Object.fromEntries(Object.entries(p.sizes).map(([k,v])=>[k,{...v,width:re(v.width),height:re(v.height),spaceWidth:re(v.spaceWidth),spaceDepth:re(v.spaceDepth)}]));
  return {...p,room:{length:re(p.room.length),width:re(p.room.width),height:re(p.room.height)},sizes};
 });
 const length=(label:string,value:Length|null,onChange:(l:Length|null)=>void,key:string)=><LengthField key={`${key}:${plan.unit}`} label={label} unit={plan.unit} value={value} source={source} t={t} onChange={onChange}/>;
 const areaText=(c:PlanChange)=>{
  const a=areaOf(c,plan.room,plan.sizes[c.id]);
  if(a.kind==='none')return <p className="structure-note">{t('dr_noArea')}</p>;
  if(a.kind==='missing')return <p className="structure-note">{t('dr_areaNeeds')}</p>;
  return <p data-testid={`dr-area-${c.id}`}>{t('dr_area',{sqft:Math.round(sqFt(a.mm2)),sqm:Math.round(sqM(a.mm2)*10)/10})} <span className="structure-note">{t(a.source==='professional'?'dr_areaByPro':'dr_areaByCustomer')}</span></p>;
 };
 const warningText=(w:Warning)=>{
  if(w.key==='aiNote')return t('dr_w_aiNote',{text:w.detail.slice(w.detail.indexOf(':')+1)});
  const c=w.changeId?byId.get(w.changeId):null;
  return tx(`dr_w_${w.key}`,{what:c?changeName(c):''});
 };
 const at=SECTIONS.indexOf(section);
 const aiMissing=<p className="dr-ai-missing" role="note" data-testid="dr-ai-missing">{t('dr_aiNeeded')}</p>;
 const aiStatus=note&&<p role={note.kind==='problem'||note.kind==='guide-none'?'alert':'status'} data-testid="dr-ai-note">
  {note.kind==='busy'?<>{t('dr_aiWorking')} <button onClick={cancelAi}>{t('dr_aiCancel')}</button></>:note.kind==='found'?(note.count?t('dr_aiFound',{count:note.count}):t('dr_aiNothing')):note.kind==='guide-none'?t('dr_guideNone'):note.text}
 </p>;
 const busy=note?.kind==='busy';

 return <section className="dr-panel" aria-label={t('dr_title')} data-testid="dr-panel">
  <div className="dr-head">
   <button onClick={onClose}>{t('dr_close')}</button>
   <p className="dr-stepof">{t('dr_stepOf',{n:at+1,total:SECTIONS.length})}</p>
  </div>
  <nav className="dr-steps" aria-label={t('dr_title')}>
   {SECTIONS.map((s,i)=><button key={s} aria-current={s===section?'step':undefined} onClick={()=>setSection(s)}><span aria-hidden="true">{i+1}</span>{tx(`dr_sec_${s}`)}</button>)}
  </nav>
  <h3 ref={heading} tabIndex={-1}>{tx(`dr_sec_${section}`)}</h3>
  {aiStatus}

  {section==='design'&&<div className="dr-body">
   <figure className="dr-pair">
    <div><img src={beforeUrl} alt={t('dr_before')}/><figcaption>{t('dr_before')}</figcaption></div>
    <div>{design&&<img src={design.url} alt={t('dr_after')}/>}<figcaption>{t('dr_after')}</figcaption></div>
   </figure>
   {designs.length>1&&<label>{t('dr_designPick')}<select aria-label={t('dr_designPick')} value={design?.id??''} onChange={event=>chooseDesign(event.target.value)}>
    {designs.map(d=><option key={d.id??''} value={d.id??''}>{d.label}</option>)}
   </select></label>}
   {designNote&&<p role="status">{t('dr_designChanged')}</p>}
   <div className="dr-card">
    <p className="viz-subhead">{t('dr_inspiration')}</p>
    <p className="structure-note">{t('dr_inspirationHelp')}</p>
    {inspirationUrl?<>
     <img className="dr-inspiration" src={inspirationUrl} alt={t('dr_inspiration')}/>
     <div className="viz-row"><button onClick={()=>update(p=>({...p,inspiration:null}))}>{t('dr_inspirationRemove')}</button>
      {ai&&<button disabled={busy} onClick={readInspiration}>{t('dr_inspirationRead')}</button>}</div>
     {plan.inspiration?.reading&&!plan.inspiration.reading.colours.length&&!plan.inspiration.reading.materials.length&&!plan.inspiration.reading.style&&<p role="status" data-testid="dr-inspiration-nothing">{t('dr_inspirationNothing')}</p>}
     {plan.inspiration?.reading&&<div data-testid="dr-inspiration-reading">
      {plan.inspiration.reading.colours.length>0&&<p>{t('dr_inspirationColours')} {plan.inspiration.reading.colours.map(c=><span key={c} className="dr-swatch" style={{background:c}} title={c}/>)}</p>}
      {plan.inspiration.reading.materials.length>0&&<p>{t('dr_inspirationMaterials',{list:plan.inspiration.reading.materials.join(', ')})}</p>}
      {plan.inspiration.reading.style&&<p>{t('dr_inspirationStyle',{style:plan.inspiration.reading.style})}</p>}
     </div>}
    </>:<label className="dr-file">{t('dr_inspirationAdd')}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>{
     const file=event.target.files?.[0];event.target.value='';if(!file)return;
     void inspirationJpeg(file).then(jpeg=>{setNote(null);update(p=>({...p,inspiration:{jpeg,reading:null}}));}).catch((error:unknown)=>{
      const why=error instanceof Error&&['type','size','small','decode','heic'].includes(error.message)?error.message:'decode';
      setNote({kind:'problem',text:tx(`vizPhoto_${why}`)});
     });
    }}/></label>}
    {!ai&&inspirationUrl&&aiMissing}
   </div>
   <div className="dr-card">
    <p className="structure-note">{t('dr_findAiHelp')}</p>
    {ai?<button className="primary-button" disabled={busy} onClick={findChanges}>{t('dr_findAi')}</button>:aiMissing}
   </div>
  </div>}

  {section==='changes'&&<div className="dr-body">
   <p className="structure-note">{t('dr_changesHelp')}</p>
   {plan.changes.length===0&&<p>{t('dr_changesEmpty')}</p>}
   <ul className="dr-changes">{plan.changes.map(c=><li key={c.id} className={`dr-change dr-${c.state}`} data-testid="dr-change">
    <div className="dr-badges">
     <strong>{changeName(c)}</strong>
     <span className="dr-badge">{tx(`dr_src_${c.source}`)}</span>
     {c.source==='ai'&&<span className="dr-badge">{tx(`dr_conf_${c.confidence}`)}</span>}
     <span className="dr-badge">{tx(`dr_pri_${c.priority}`)}</span>
     <span className="dr-badge">{tx(`dr_help_${RULES[c.kind].help}`)}</span>
     <span className="dr-badge dr-state">{tx(`dr_state_${c.state}`)}</span>
    </div>
    {c.state!=='removed'&&<>
     <label>{t('dr_kindLabel')}<select aria-label={t('dr_kindLabel')} value={c.kind} onChange={event=>edit(c.id,{kind:event.target.value as ChangeKind})}>{CHANGE_KINDS.map(k=><option key={k} value={k}>{kindName(k)}</option>)}</select></label>
     <label>{t('roomAiSurface')}<select aria-label={t('roomAiSurface')} value={c.target} onChange={event=>edit(c.id,{target:event.target.value as Target})}>{TARGETS.map(x=><option key={x} value={x}>{tx(`roomAiSurface_${x}`)}</option>)}</select></label>
     <label>{t('dr_existing')}<input type="text" aria-label={t('dr_existing')} maxLength={80} value={c.existing} placeholder={t('dr_existingPlaceholder')} onChange={event=>edit(c.id,{existing:event.target.value})}/></label>
     <label>{t('dr_desired')}<input type="text" aria-label={t('dr_desired')} maxLength={80} value={c.desired} placeholder={t('dr_desiredPlaceholder')} onChange={event=>edit(c.id,{desired:event.target.value})}/></label>
    </>}
    <div className="viz-row viz-row-small">
     {c.state!=='confirmed'&&c.state!=='removed'&&<button className="primary-button" onClick={()=>edit(c.id,{state:'confirmed'})}>{t('dr_confirm')}</button>}
     {c.state!=='retained'&&c.state!=='removed'&&<button onClick={()=>edit(c.id,{state:'retained'})}>{t('dr_keepAsIs')}</button>}
     {c.state!=='removed'?<button onClick={()=>edit(c.id,{state:'removed'})}>{t('dr_removeChange')}</button>:<button onClick={()=>edit(c.id,{state:c.source==='ai'?'proposed':'confirmed'})}>{t('dr_restore')}</button>}
    </div>
   </li>)}</ul>
   <div className="viz-row">
    <label>{t('dr_kindLabel')}<select aria-label={t('dr_kindLabel')} value={addKind} onChange={event=>setAddKind(event.target.value as ChangeKind)}>{CHANGE_KINDS.map(k=><option key={k} value={k}>{kindName(k)}</option>)}</select></label>
    <button disabled={plan.changes.length>=MAX_CHANGES} onClick={()=>update(p=>({...p,changes:addChange(p.changes,addKind,newId)}))}>{t('dr_addChange')}</button>
   </div>
   {plan.changes.length>=MAX_CHANGES&&<p className="structure-note">{t('dr_changesFull',{max:MAX_CHANGES})}</p>}
  </div>}

  {section==='measure'&&<div className="dr-body">
   <p className="structure-note">{t('dr_measureHelp')}</p>
   <div className="viz-row">
    <label>{t('dr_unit')}<select aria-label={t('dr_unit')} value={plan.unit} onChange={event=>update(p=>({...p,unit:event.target.value as Unit}))}><option value="ft">{t('dr_unitFt')}</option><option value="m">{t('dr_unitM')}</option></select></label>
    <label>{t('dr_byWhom')}<select aria-label={t('dr_byWhom')} value={source} onChange={event=>setSource(event.target.value as MeasureSource)}><option value="customer">{t('dr_byCustomer')}</option><option value="professional">{t('dr_byPro')}</option></select></label>
   </div>
   <fieldset className="dr-card"><legend>{t('dr_room')}</legend>
    {length(t('dr_roomLength'),plan.room.length,l=>update(p=>({...p,room:{...p.room,length:l}})),'room-length')}
    {length(t('dr_roomWidth'),plan.room.width,l=>update(p=>({...p,room:{...p.room,width:l}})),'room-width')}
    {length(t('dr_roomHeight'),plan.room.height,l=>update(p=>({...p,room:{...p.room,height:l}})),'room-height')}
   </fieldset>
   {confirmed.map(c=>{const size=plan.sizes[c.id]??EMPTY_SIZE,measure=measureOf(c);return <fieldset key={c.id} className="dr-card" data-testid="dr-measure-change"><legend>{changeName(c)}</legend>
    {measure==='wall-area'&&<>
     {length(t('dr_wallWidth'),size.width,l=>setSize(c.id,{width:l}),`${c.id}-w`)}
     <p className="viz-subhead">{t('dr_openings')}</p>
     {size.openings.map((o,i)=><div key={i} className="viz-row">
      {length(t('dr_openingWidth'),{mm:o.width,source},l=>setSize(c.id,{openings:size.openings.map((x,j)=>j===i?{...x,width:l?.mm??x.width}:x)}),`${c.id}-o${i}w`)}
      {length(t('dr_openingHeight'),{mm:o.height,source},l=>setSize(c.id,{openings:size.openings.map((x,j)=>j===i?{...x,height:l?.mm??x.height}:x)}),`${c.id}-o${i}h`)}
      <button onClick={()=>setSize(c.id,{openings:size.openings.filter((_,j)=>j!==i)})}>{t('dr_removeOpening')}</button>
     </div>)}
     {size.openings.length<10&&<button onClick={()=>setSize(c.id,{openings:[...size.openings,{width:914,height:2134}]})}>{t('dr_addOpening')}</button>}
    </>}
    {measure==='front-area'&&<>{length(t('dr_frontWidth'),size.width,l=>setSize(c.id,{width:l}),`${c.id}-w`)}{length(t('dr_frontHeight'),size.height,l=>setSize(c.id,{height:l}),`${c.id}-h`)}</>}
    {measure==='item-size'&&<>
     {length(t('dr_itemWidth'),size.width,l=>setSize(c.id,{width:l}),`${c.id}-w`)}{length(t('dr_itemDepth'),size.height,l=>setSize(c.id,{height:l}),`${c.id}-d`)}
     {length(t('dr_spaceWidth'),size.spaceWidth,l=>setSize(c.id,{spaceWidth:l}),`${c.id}-sw`)}{length(t('dr_spaceDepth'),size.spaceDepth,l=>setSize(c.id,{spaceDepth:l}),`${c.id}-sd`)}
     {fits(size)!=='unknown'&&<p role="status">{fits(size)==='fits'?'✓':'✗'} {fits(size)==='fits'?'':t('dr_w_furnitureFit',{what:changeName(c)})}</p>}
    </>}
    {areaText(c)}
   </fieldset>;})}
   <div className="dr-card" data-testid="dr-checks"><p className="viz-subhead">{t('dr_checks')}</p>
    {warnings.length===0?<p>{t('dr_noChecks')}</p>:<ul>{warnings.map(w=><li key={w.id} className={`dr-warn dr-warn-${w.level}`}><span className="dr-badge">{tx(`dr_level_${w.level}`)}</span> {warningText(w)}</li>)}</ul>}
   </div>
  </div>}

  {section==='options'&&<div className="dr-body">
   <div className="dr-tiers" role="radiogroup" aria-label={t('dr_sec_options')}>
    {TIERS.map(x=><label key={x} className="dr-tier"><input type="radio" name="dr-tier" checked={plan.tier===x} onChange={()=>update(p=>({...p,tier:x as Tier}))}/><strong>{tx(`dr_tier_${x}`)}</strong><span className="structure-note">{tx(`dr_tierHelp_${x}`)}</span></label>)}
   </div>
   <p className="structure-note">{t('dr_noPrices')}</p>
   {confirmed.length===0?<p>{t('dr_planEmpty')}</p>:<ul className="dr-changes">{tierPlan(plan.tier,plan.changes).map(line=>{const c=byId.get(line.changeId)!,list=ALTERNATIVES[c.kind],alt=chosenAlternative(c,plan.tier,plan.choices[c.id]);return <li key={c.id} className="dr-change" data-testid="dr-option">
    <strong>{changeName(c)}</strong> <span className="dr-badge">{t(line.now?'dr_now':'dr_later')}</span>
    {list&&alt?<>
     <label>{t('dr_material')}<select aria-label={t('dr_material')} value={alt.id} onChange={event=>update(p=>({...p,choices:{...p.choices,[c.id]:event.target.value}}))}>{list.map(a=><option key={a.id} value={a.id}>{tx(`dr_alt_${a.id}`)} · {tx(`dr_cost_${a.cost}`)}</option>)}</select></label>
     <p className="structure-note">{tx(`dr_altWhy_${alt.id}`)}</p>
    </>:<p className="structure-note">{t('dr_noAlternatives')}</p>}
   </li>;})}</ul>}
  </div>}

  {section==='guide'&&<div className="dr-body">
   {!ai?aiMissing:confirmed.length===0?<p>{t('dr_planEmpty')}</p>:<>
    <p className="structure-note">{t('dr_guideHelp')}</p>
    <button className="primary-button" disabled={busy} onClick={makeGuide}>{t(guide?'dr_guideRemake':'dr_guideMake')}</button>
   </>}
   {guide&&plan.guide?.basis!==undefined&&plan.guide.basis!==guideBasis(plan.changes)&&<p role="status">{t('dr_guideOld')}</p>}
   {guide&&<>
    <p className="dr-disclaimer">{t('dr_guideDisclaimer')}</p>
    {PHASES.map(phase=>{const tasks=guide.tasks.filter(x=>x.phase===phase);return tasks.length>0&&<section key={phase} className="dr-phase"><h4>{tx(`dr_phase_${phase}`)}</h4>
     {tasks.map(task=><TaskCard key={task.id} task={task} t={t} tx={tx} names={task.changeIds.map(id=>byId.get(id)).filter((c):c is PlanChange=>!!c).map(changeName)} after={task.dependsOn.map(d=>guide.tasks.find(x=>x.id===d)?.title).filter((s):s is string=>!!s)}/>)}
    </section>;})}
   </>}
  </div>}

  {section==='materials'&&<div className="dr-body">
   <p className="dr-disclaimer">{t('dr_quantityNote')}</p>
   {!guide&&<p className="structure-note">{t('dr_materialsNoGuide')}</p>}
   {guide&&<section className="dr-card"><p className="viz-subhead">{t('dr_materialsFromGuide')}</p>
    <ul>{guide.tasks.filter(x=>x.materials.length||x.tools.length).map(x=><li key={x.id}><strong>{x.title}</strong>
     {x.materials.length>0&&<ul>{x.materials.map((m,i)=><li key={i}>{m.name}{m.purpose&&<span className="structure-note"> — {m.purpose}</span>}</li>)}</ul>}
     {x.tools.length>0&&<p>{t('dr_task_tools')}: {x.tools.join(', ')}</p>}
    </li>)}</ul>
   </section>}
   <ul className="dr-changes">{confirmed.map(c=>{const alt=chosenAlternative(c,plan.tier,plan.choices[c.id]);return <li key={c.id} className="dr-change" data-testid="dr-material-area"><strong>{changeName(c)}</strong>{alt&&<p>{tx(`dr_alt_${alt.id}`)}</p>}{areaText(c)}</li>;})}</ul>
  </div>}

  {section==='progress'&&<div className="dr-body">
   <figure className="dr-pair dr-goal"><div><img src={beforeUrl} alt={t('dr_before')}/><figcaption>{t('dr_before')}</figcaption></div><div>{design&&<img src={design.url} alt={t('dr_goal')}/>}<figcaption>{t('dr_goal')}</figcaption></div></figure>
   <p className="structure-note">{t('dr_progressHelp')}</p>
   <progress max={done.total||1} value={done.done} aria-label={t('dr_progressBar',done)}/>
   <p role="status" data-testid="dr-progress">{t('dr_progressBar',done)}</p>
   <ul className="dr-checklist">{items.map(item=>{
    const label=item.taskId?guide?.tasks.find(x=>x.id===item.taskId)?.title??'':item.changeId?t('dr_m_change',{what:byId.get(item.changeId)?changeName(byId.get(item.changeId)!):''}):tx(`dr_m_${item.milestone}`);
    return <li key={item.id}><label><input type="checkbox" checked={plan.ticks[item.id]===true} onChange={event=>{const on=event.target.checked;update(p=>({...p,ticks:{...p.ticks,[item.id]:on}}));}}/>{label}</label></li>;
   })}</ul>
  </div>}

  {saveNote&&<p role={saveNote==='saved'?'status':'alert'} data-testid="dr-save-note">{t(saveNote==='saved'?'dr_saved':'dr_saveFailed')}</p>}
  <div className="viz-row dr-nav">
   <button disabled={at===0} onClick={()=>setSection(SECTIONS[at-1]!)}>{t('dr_back')}</button>
   <button className="primary-button" disabled={at===SECTIONS.length-1} onClick={()=>setSection(SECTIONS[at+1]!)}>{t('dr_next')}</button>
  </div>
 </section>;
}

type Tr=<K extends MessageKey>(key:K,...args:MessageArgs<K>)=>string;
function TaskCard({task,t,tx,names,after}:{task:GuideTask;t:Tr;tx:(key:string,values?:Record<string,string|number>)=>string;names:readonly string[];after:readonly string[]}){
 const list=(key:MessageKey,values:readonly string[])=>values.length>0&&<><p className="viz-subhead">{tx(key)}</p><ul>{values.map((v,i)=><li key={i}>{v}</li>)}</ul></>;
 if(task.electrician)return <details className="dr-task dr-electrician" open data-testid="dr-task"><summary><strong>{t('dr_electricianTitle')}</strong></summary>
  {names.length>0&&<p>{t('dr_for',{list:names.join(', ')})}</p>}<p>{t('dr_electricianText')}</p></details>;
 return <details className="dr-task" data-testid="dr-task"><summary><strong>{task.title}</strong> <span className="dr-badge">{tx(`dr_help_${task.help}`)}</span></summary>
  {task.general&&<p className="structure-note">{tx(`dr_general_${task.general}`)}</p>}
  {names.length>0&&<p>{t('dr_for',{list:names.join(', ')})}</p>}
  {task.why&&<p><strong>{t('dr_task_why')}:</strong> {task.why}</p>}
  {task.where&&<p><strong>{t('dr_task_where')}:</strong> {task.where}</p>}
  {after.length>0&&<p><strong>{t('dr_task_after')}:</strong> {after.join(', ')}</p>}
  {task.materials.length>0&&<><p className="viz-subhead">{t('dr_task_materials')}</p><ul>{task.materials.map((m,i)=><li key={i}>{m.name}{m.purpose&&<span className="structure-note"> — {m.purpose}</span>}</li>)}</ul></>}
  {list('dr_task_tools',task.tools)}{list('dr_task_prep',task.prep)}
  {task.steps.length>0&&<><p className="viz-subhead">{t('dr_task_steps')}</p><ol>{task.steps.map((s,i)=><li key={i}>{s}</li>)}</ol></>}
  <p><strong>{t('dr_task_help')}:</strong> {tx(`dr_help_${task.help}`)}{task.helpWhy&&` — ${task.helpWhy}`}</p>
  {task.output&&<p><strong>{t('dr_task_output')}:</strong> {task.output}</p>}
  {list('dr_task_checklist',task.checklist)}{list('dr_task_cautions',task.cautions)}
  {task.wiringRemoved&&<p role="note">{t('dr_wiringRemoved')}</p>}
 </details>;
}

/** One length in feet + inches or metres; an impossible value is shown as a problem and not used. */
function LengthField({label,unit,value,source,onChange,t}:{label:string;unit:Unit;value:Length|null;source:MeasureSource;onChange(l:Length|null):void;t:Tr}){
 const start=value?unit==='ft'?toFeetInches(value.mm):{feet:toMetres(value.mm),inches:0}:null;
 const [a,setA]=useState(start?String(start.feet):''),[b,setB]=useState(start&&unit==='ft'?String(start.inches):''),[bad,setBad]=useState(false);
 const commit=(x:string,y:string)=>{
  if(!x.trim()&&!y.trim()){setBad(false);onChange(null);return;}
  const mm=unit==='ft'?fromFeetInches(Number(x||0),Number(y||0)):fromMetres(Number(x));
  setBad(mm===null);onChange(mm===null?null:{mm,source});
 };
 return <div className="dr-length"><span>{label}</span>
  {unit==='ft'?<>
   <label><input type="number" inputMode="decimal" min={0} step={1} value={a} aria-label={`${label} ${t('dr_feet')}`} onChange={event=>{setA(event.target.value);commit(event.target.value,b);}}/>{t('dr_feet')}</label>
   <label><input type="number" inputMode="decimal" min={0} max={11.9} step={0.5} value={b} aria-label={`${label} ${t('dr_inches')}`} onChange={event=>{setB(event.target.value);commit(a,event.target.value);}}/>{t('dr_inches')}</label>
  </>:<label><input type="number" inputMode="decimal" min={0} step={0.01} value={a} aria-label={`${label} ${t('dr_metres')}`} onChange={event=>{setA(event.target.value);commit(event.target.value,'');}}/>{t('dr_metres')}</label>}
  {bad&&<span role="alert" className="dr-bad">{t('dr_badSize')}</span>}
 </div>;
}
