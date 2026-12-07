import {useCallback,useEffect,useRef,useState} from 'react';
import {message} from '../i18n/messages';
import type {Locale,MessageKey} from '../i18n/messages';
import {Icon} from '../ui/Icon';
import {MODES,pick} from './catalogue';
import type {DesignMode} from './catalogue';
import {DesignStoreError,filterProjects,MAX_PROJECTS,UNDO_MS} from './design-projects';
import type {DesignProject,DesignProjects,StoreProblem} from './design-projects';

/**
 * D97 "My designs" (MASTER §3.5 dashboard, on this device only): search, sort (recent / name), filter by what is in the
 * photo, cards with cover, name, kind, date and version count; rename (1–80), duplicate, favourite, delete with an
 * in-page confirmation and a 10 s Undo. An empty list shows a 3-step guide.
 */
export function DesignList({locale,store,onOpen,onNew}:{locale:Locale;store:DesignProjects;onOpen(id:string):void;onNew():void}){
 const t=(key:MessageKey)=>message(locale,key as 'brandName'); // plain keys only
 const [all,setAll]=useState<DesignProject[]|null>(null),[search,setSearch]=useState(''),[sort,setSort]=useState<'recent'|'name'>('recent'),[mode,setMode]=useState<DesignMode|null>(null);
 const [covers,setCovers]=useState<ReadonlyMap<string,string>>(new Map()),[problem,setProblem]=useState<StoreProblem|null>(null);
 const [asking,setAsking]=useState<string|null>(null),[renaming,setRenaming]=useState<{id:string;name:string}|null>(null),[undo,setUndo]=useState<DesignProject|null>(null);
 const coverUrls=useRef(new Map<string,string>()),undoTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const refresh=useCallback(async()=>{try{setAll(await store.list());}catch(e){setProblem(e instanceof DesignStoreError?e.code:'failed');setAll([]);}},[store]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>()=>{for(const url of coverUrls.current.values())URL.revokeObjectURL?.(url);if(undoTimer.current)clearTimeout(undoTimer.current);},[]);
 useEffect(()=>{ // cover pictures, loaded once each
  let live=true;
  void (async()=>{for(const p of all??[]){
   if(coverUrls.current.has(p.coverId))continue;
   try{const image=await store.picture(p.coverId);if(!live)return;coverUrls.current.set(p.coverId,URL.createObjectURL?.(new Blob([image.jpeg as Uint8Array<ArrayBuffer>],{type:'image/jpeg'}))??'');setCovers(new Map(coverUrls.current));}catch{/* the card shows no cover */}
  }})();
  return ()=>{live=false;};
 },[all,store]);
 const act=async(work:()=>Promise<unknown>)=>{setProblem(null);try{await work();}catch(e){setProblem(e instanceof DesignStoreError?e.code:'failed');}await refresh();};
 const remove=(project:DesignProject)=>act(async()=>{
  await store.remove(project.id);setAsking(null);setUndo(project);
  if(undoTimer.current)clearTimeout(undoTimer.current);
  undoTimer.current=setTimeout(()=>{setUndo(null);void store.purge().then(refresh,()=>undefined);},UNDO_MS);
 });
 const restore=(project:DesignProject)=>act(async()=>{if(undoTimer.current)clearTimeout(undoTimer.current);setUndo(null);await store.restore(project.id);});
 const visible=filterProjects(all??[],{search,sort,mode});
 const full=(all?.length??0)>=MAX_PROJECTS,date=(at:number)=>new Date(at).toLocaleDateString(locale==='hi'?'hi-IN':'en-IN',{day:'numeric',month:'short',year:'numeric'});
 if(all===null)return null;

 return <section className="design-step design-list" aria-labelledby="design-list-title" data-testid="design-list">
  <div className="design-list-head">
   <h2 id="design-list-title">{t('designMyDesigns')} <small>{message(locale,'designMyDesignsCount',{n:all.length,max:MAX_PROJECTS})}</small></h2>
   <button type="button" className="primary-button" disabled={full} onClick={onNew}><Icon name="photo"/>{t('designNew')}</button>
  </div>
  {full&&<p className="design-help">{t('designStore_projects')}</p>}
  {!store.persistent&&<p className="design-help">{t('designNotKept')}</p>}
  {problem&&<p role="alert" className="design-problem">{t(`designStore_${problem}`)}</p>}
  {undo&&<p role="status" className="design-undo" data-testid="design-undo">{message(locale,'designDeleted',{name:undo.name})} <button type="button" className="design-link" onClick={()=>{void restore(undo);}}>{t('designUndo')}</button></p>}
  {all.length===0
   ?<div className="design-empty" data-testid="design-empty"><h3>{t('designEmptyTitle')}</h3>
    <ol>{(['designEmpty1','designEmpty2','designEmpty3'] as const).map(k=><li key={k}>{t(k)}</li>)}</ol></div>
   :<>
    <div className="design-list-tools">
     <label className="design-search">{t('designSearch')}<input type="search" value={search} onChange={event=>setSearch(event.target.value)}/></label>
     <label className="design-search">{t('designSortLabel')}<select value={sort} onChange={event=>setSort(event.target.value==='name'?'name':'recent')}>
      <option value="recent">{t('designSortRecent')}</option><option value="name">{t('designSortName')}</option></select></label>
    </div>
    <fieldset className="design-chips"><legend className="visually-hidden">{t('designFilterLabel')}</legend>
     {[{id:null,text:t('designFilterAll')},...MODES.map(m=>({id:m.id,text:pick(m.label,locale)}))].map(option=><label key={option.id??'all'} className="design-chip">
      <input type="radio" name="design-filter" checked={mode===option.id} onChange={()=>setMode(option.id)}/><span>{option.text}</span></label>)}
    </fieldset>
    {visible.length===0&&<p className="design-help">{t('designNoMatch')}</p>}
    <ul className="design-cards">
     {visible.map(p=><li key={p.id} className="design-card" data-testid="design-card">
      <button type="button" className="design-card-open" aria-label={message(locale,'designOpen',{name:p.name})} onClick={()=>onOpen(p.id)}>
       {covers.get(p.coverId)?<img src={covers.get(p.coverId)} alt=""/>:<span className="design-card-blank" aria-hidden="true"/>}
       <span className="design-card-text"><strong>{p.name}</strong>
        <small>{pick(MODES.find(m=>m.id===p.mode)!.label,locale)} · {message(locale,'designCardVersions',{n:p.versions})}</small>
        <small>{message(locale,'designCardDate',{date:date(p.updatedAt)})}</small></span>
      </button>
      <div className="design-card-actions">
       <button type="button" className="design-secondary" aria-pressed={p.favourite} onClick={()=>{void act(()=>store.favourite(p.id,!p.favourite));}}><Icon name="star"/>{t('designFavourite')}</button>
       <button type="button" className="design-secondary" onClick={()=>{setRenaming({id:p.id,name:p.name});setAsking(null);}}>{t('designRename')}</button>
       <button type="button" className="design-secondary" disabled={full} onClick={()=>{void act(()=>store.duplicate(p.id,name=>message(locale,'designCopyName',{name})));}}>{t('designDuplicate')}</button>
       <button type="button" className="design-secondary" onClick={()=>{setAsking(p.id);setRenaming(null);}}>{t('designDelete')}</button>
      </div>
      {renaming?.id===p.id&&<form className="design-inline" onSubmit={event=>{event.preventDefault();void act(async()=>{await store.rename(p.id,renaming.name);setRenaming(null);});}}>
       <label>{t('designRenameLabel')}<input value={renaming.name} maxLength={80} onChange={event=>setRenaming({id:p.id,name:event.target.value})}/></label>
       <button type="submit" className="primary-button">{t('designRenameSave')}</button>
       <button type="button" className="design-secondary" onClick={()=>setRenaming(null)}>{t('designKeep')}</button>
      </form>}
      {asking===p.id&&<div className="design-inline" role="group" aria-label={t('designDelete')}>
       <p>{message(locale,'designDeleteAsk',{name:p.name})}</p>
       <button type="button" className="primary-button design-danger" onClick={()=>{void remove(p);}}>{t('designDeleteYes')}</button>
       <button type="button" className="design-secondary" onClick={()=>setAsking(null)}>{t('designKeep')}</button>
      </div>}
     </li>)}
    </ul>
   </>}
 </section>;
}
