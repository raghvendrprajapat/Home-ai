import type {DesignMode} from './catalogue';
import type {DesignChoice,EditRequest} from './redesign-client';

/**
 * D97 AI Redesign projects kept on this device (MASTER §3.3 Run again, §3.4 version tree, §3.5 projects), without an
 * account or cloud (the owner: accounts, database and storage come later). One project = one source photo and its
 * version tree. Images are immutable records shared by id, so Duplicate copies only the small records (copy-on-write);
 * an image is removed only when no version uses it any more. Everything lives in its own IndexedDB database, separate
 * from drawings and Room photo sessions. Nothing here leaves the device.
 */
export const DB_NAME='gharplan-redesign',MAX_PROJECTS=10,MAX_PROJECT_VERSIONS=500,UNDO_MS=10_000,MAX_NAME=80;
export type VersionAction='photo'|'design'|'edit';
export interface StoredImage {readonly id:string;readonly jpeg:Uint8Array;readonly width:number;readonly height:number}
export interface DesignProject {
 readonly id:string;readonly name:string;readonly mode:DesignMode;readonly space:string;
 readonly createdAt:number;readonly updatedAt:number;readonly favourite:boolean;
 /** Set when deleted; the project is hidden and removed for good UNDO_MS later (or by the next purge). */
 readonly deletedAt:number|null;
 /** The thumbnail image of the newest version (the card cover). */
 readonly coverId:string;
 /** Versions in the tree, the photo included. */
 readonly versions:number;
 /** The number the next version gets (numbers are never reused, so "Version 3" stays Version 3 after deletes). */
 readonly nextNumber:number;
}
export interface DesignVersion {
 readonly id:string;readonly projectId:string;
 /** null only for the photo (the root). */
 readonly parentId:string|null;
 readonly number:number;readonly action:VersionAction;
 /** The choices that made it (for an edit: those of the design it came from), so Run again can repeat them. */
 readonly choice:DesignChoice|null;
 /** D98 edits only: the tool and its options, and the marked area (encodeMask runs) when the tool used one. */
 readonly edit?:EditRequest|null;readonly mask?:Uint8Array|null;
 readonly imageId:string;readonly thumbId:string;readonly createdAt:number;readonly favourite:boolean;
 /** Batch 4: the person's 👍/👎 on this version (absent or null when not given). Never on the photo. */
 readonly feedback?:DesignFeedback|null;
}
/** MASTER §3.11 result feedback: thumbs up/down, and for "down" optional reasons. Kept on the device only (D101 Batch 4). */
export const FEEDBACK_REASONS=['layout','unrealistic','style','artifacts','other'] as const;
export type FeedbackReason=(typeof FEEDBACK_REASONS)[number];
export interface DesignFeedback {readonly vote:'up'|'down';readonly reasons:readonly FeedbackReason[];readonly at:number}
/** A clean feedback record: known reasons only, each once, in the fixed order; reasons only with "down"; otherwise null. */
export function cleanFeedback(raw:unknown):DesignFeedback|null{
 if(!raw||typeof raw!=='object')return null;const f=raw as Record<string,unknown>;
 if((f.vote!=='up'&&f.vote!=='down')||!isTime(f.at))return null;
 const given=Array.isArray(f.reasons)?f.reasons:[];
 return {vote:f.vote,reasons:f.vote==='down'?FEEDBACK_REASONS.filter(r=>given.includes(r)):[],at:f.at};
}
const isFeedback=(v:unknown)=>v===undefined||v===null||(()=>{const c=cleanFeedback(v);const f=v as DesignFeedback;return !!c&&Array.isArray(f.reasons)&&c.reasons.length===f.reasons.length&&c.reasons.every((r,i)=>r===f.reasons[i]);})();
export type StoreProblem='quota'|'failed'|'damaged'|'missing'|'projects'|'versions'|'name'|'root';
export class DesignStoreError extends Error {constructor(readonly code:StoreProblem){super(code);this.name='DesignStoreError';}}

/** All writes of one action, applied together (all or nothing). */
export interface Writes {
 readonly projects?:readonly DesignProject[];readonly versions?:readonly DesignVersion[];readonly images?:readonly StoredImage[];
 readonly deleteProjects?:readonly string[];readonly deleteVersions?:readonly string[];readonly deleteImages?:readonly string[];
}
/** Where projects are kept: IndexedDB in the app, memory in tests or where the browser cannot keep data. */
export interface DesignPort {
 projects():Promise<unknown[]>;
 /** Every version of every project (small records, no image bytes). */
 versions():Promise<unknown[]>;
 image(id:string):Promise<unknown>;
 write(writes:Writes):Promise<void>;
}

const MODES:readonly string[]=['interior','exterior','garden'];
const isBytes=(v:unknown):v is Uint8Array=>v instanceof Uint8Array&&v.length>0;
const isTime=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const isCount=(v:unknown,min=0)=>Number.isSafeInteger(v)&&(v as number)>=min;
export function isDesignProject(v:unknown):v is DesignProject{
 if(!v||typeof v!=='object')return false;const p=v as Record<string,unknown>;
 return typeof p.id==='string'&&typeof p.name==='string'&&p.name.length>=1&&p.name.length<=MAX_NAME&&MODES.includes(p.mode as string)&&typeof p.space==='string'
  &&isTime(p.createdAt)&&isTime(p.updatedAt)&&typeof p.favourite==='boolean'&&(p.deletedAt===null||isTime(p.deletedAt))&&typeof p.coverId==='string'
  &&isCount(p.versions,1)&&isCount(p.nextNumber,1);
}
export function isDesignVersion(v:unknown):v is DesignVersion{
 if(!v||typeof v!=='object')return false;const s=v as Record<string,unknown>;
 return typeof s.id==='string'&&typeof s.projectId==='string'&&(s.parentId===null||typeof s.parentId==='string')&&isCount(s.number)
  &&(s.action==='photo'&&s.parentId===null&&s.choice===null||s.action==='design'&&s.parentId!==null&&!!s.choice&&typeof s.choice==='object'
   ||s.action==='edit'&&s.parentId!==null&&(s.choice===null||typeof s.choice==='object')&&!!s.edit&&typeof s.edit==='object'&&typeof (s.edit as {action?:unknown}).action==='string')
  &&(s.mask===undefined||s.mask===null||s.mask instanceof Uint8Array)
  &&typeof s.imageId==='string'&&typeof s.thumbId==='string'&&isTime(s.createdAt)&&typeof s.favourite==='boolean'
  &&isFeedback(s.feedback)&&!(s.action==='photo'&&s.feedback);
}
export function isStoredImage(v:unknown):v is StoredImage{
 if(!v||typeof v!=='object')return false;const i=v as Record<string,unknown>;
 return typeof i.id==='string'&&isBytes(i.jpeg)&&isCount(i.width,1)&&isCount(i.height,1);
}
/** A project name: trimmed, inner runs of spaces made one, 1–80 characters; otherwise null. */
export function cleanName(raw:string):string|null{
 const name=raw.normalize('NFC').replace(/\s+/g,' ').trim();
 return name.length>=1&&name.length<=MAX_NAME?name:null;
}
/** "<type> · <date>", for example "Living room · 7 Dec 2026" (MASTER §3.5), cut to 80 characters. */
export function defaultName(type:string,at:number,locale:string):string{
 const date=new Date(at).toLocaleDateString(locale==='hi'?'hi-IN':'en-IN',{day:'numeric',month:'short',year:'numeric'});
 return `${type} · ${date}`.slice(0,MAX_NAME);
}
/** The versions to keep after deleting `id`: its children move up to its parent (MASTER §3.4). The photo cannot go. */
export function withoutVersion(list:readonly DesignVersion[],id:string):DesignVersion[]{
 const gone=list.find(v=>v.id===id);
 if(!gone)throw new DesignStoreError('missing');
 if(gone.parentId===null)throw new DesignStoreError('root');
 return list.filter(v=>v.id!==id).map(v=>v.parentId===id?{...v,parentId:gone.parentId}:v);
}
/** Depth-first order with each version's depth (children oldest first), for drawing the tree. */
export function treeOrder(list:readonly DesignVersion[]):{version:DesignVersion;depth:number}[]{
 const children=new Map<string|null,DesignVersion[]>();
 for(const v of list){const key=list.some(p=>p.id===v.parentId)?v.parentId:null;children.set(key,[...children.get(key)??[],v]);}
 for(const c of children.values())c.sort((a,b)=>a.number-b.number||a.createdAt-b.createdAt);
 const out:{version:DesignVersion;depth:number}[]=[],seen=new Set<string>();
 const walk=(parent:string|null,depth:number)=>{for(const v of children.get(parent)??[]){if(seen.has(v.id))continue;seen.add(v.id);out.push({version:v,depth});walk(v.id,depth+1);}};
 walk(null,0);
 return out;
}
export interface ListQuery {readonly search?:string;readonly sort?:'recent'|'name';readonly mode?:DesignMode|null}
/** The visible projects: not deleted, matching the search (name, any case) and mode; newest change first or by name. */
export function filterProjects(list:readonly DesignProject[],query:ListQuery={}):DesignProject[]{
 const words=(query.search??'').toLocaleLowerCase().trim();
 return list.filter(p=>p.deletedAt===null&&(!query.mode||p.mode===query.mode)&&(!words||p.name.toLocaleLowerCase().includes(words)))
  .sort(query.sort==='name'?(a,b)=>a.name.localeCompare(b.name)||b.updatedAt-a.updatedAt:(a,b)=>b.updatedAt-a.updatedAt||(a.id<b.id?-1:1));
}

const quota=(e:unknown)=>!!e&&typeof e==='object'&&('name' in e&&e.name==='QuotaExceededError'||'code' in e&&e.code===22);
const problem=(e:unknown,fallback:StoreProblem)=>e instanceof DesignStoreError?e:new DesignStoreError(quota(e)?'quota':fallback);
export interface NewImage {readonly jpeg:Uint8Array;readonly width:number;readonly height:number}
export interface StoreOptions {readonly now?:()=>number;readonly newId?:()=>string;readonly maxProjects?:number;readonly maxVersions?:number}

export class DesignProjects {
 private readonly now:()=>number;private readonly newId:()=>string;private readonly maxProjects:number;private readonly maxVersions:number;
 constructor(private readonly port:DesignPort,readonly persistent:boolean,options:StoreOptions={}){
  this.now=options.now??(()=>Date.now());this.newId=options.newId??(()=>crypto.randomUUID());
  this.maxProjects=options.maxProjects??MAX_PROJECTS;this.maxVersions=options.maxVersions??MAX_PROJECT_VERSIONS;
 }
 private async all():Promise<{projects:DesignProject[];versions:DesignVersion[]}>{
  try{
   const [projects,versions]=await Promise.all([this.port.projects(),this.port.versions()]);
   // A damaged or foreign record is skipped, never half-opened.
   return {projects:projects.filter(isDesignProject),versions:versions.filter(isDesignVersion)};
  }catch(e){throw problem(e,'failed');}
 }
 private async write(writes:Writes):Promise<void>{try{await this.port.write(writes);}catch(e){throw problem(e,'failed');}}
 private image(bytes:NewImage):StoredImage{return {id:this.newId(),jpeg:bytes.jpeg,width:bytes.width,height:bytes.height};}
 /** Images no remaining version uses, among `candidates`. */
 private unused(candidates:Iterable<string>,remaining:readonly DesignVersion[]):string[]{
  const used=new Set(remaining.flatMap(v=>[v.imageId,v.thumbId]));return [...new Set(candidates)].filter(id=>!used.has(id));
 }
 private async project(id:string):Promise<{project:DesignProject;versions:DesignVersion[];all:{projects:DesignProject[];versions:DesignVersion[]}}>{
  const all=await this.all(),project=all.projects.find(p=>p.id===id&&p.deletedAt===null);
  if(!project)throw new DesignStoreError('missing');
  return {project,versions:all.versions.filter(v=>v.projectId===id),all};
 }
 /** Visible projects (MASTER §3.5 dashboard). Deletions older than the undo time are removed first. */
 async list(query:ListQuery={}):Promise<DesignProject[]>{
  await this.purge().catch(()=>undefined);
  return filterProjects((await this.all()).projects,query);
 }
 async count():Promise<number>{return filterProjects((await this.all()).projects).length;}
 /** A new project from a photo; its root version is the photo. Pending deletions are finished first. */
 async create(input:{name:string;mode:DesignMode;space:string;photo:NewImage;thumb:NewImage}):Promise<{project:DesignProject;versions:DesignVersion[]}>{
  await this.purge(true);
  if(filterProjects((await this.all()).projects).length>=this.maxProjects)throw new DesignStoreError('projects');
  const name=cleanName(input.name);if(!name)throw new DesignStoreError('name');
  const at=this.now(),photo=this.image(input.photo),thumb=this.image(input.thumb),id=this.newId();
  const root:DesignVersion={id:this.newId(),projectId:id,parentId:null,number:0,action:'photo',choice:null,imageId:photo.id,thumbId:thumb.id,createdAt:at,favourite:false};
  const project:DesignProject={id,name,mode:input.mode,space:input.space,createdAt:at,updatedAt:at,favourite:false,deletedAt:null,coverId:thumb.id,versions:1,nextNumber:1};
  await this.write({projects:[project],versions:[root],images:[photo,thumb]});
  return {project,versions:[root]};
 }
 async open(id:string):Promise<{project:DesignProject;versions:DesignVersion[]}>{const {project,versions}=await this.project(id);return {project,versions};}
 async rename(id:string,raw:string):Promise<DesignProject>{
  const name=cleanName(raw);if(!name)throw new DesignStoreError('name');
  const {project}=await this.project(id),next={...project,name,updatedAt:this.now()};await this.write({projects:[next]});return next;
 }
 async favourite(id:string,on:boolean):Promise<DesignProject>{
  const {project}=await this.project(id),next={...project,favourite:on};await this.write({projects:[next]});return next;
 }
 /** A copy with new ids for the project and its versions; the images are shared (they never change). */
 async duplicate(id:string,copyName:(name:string)=>string):Promise<DesignProject>{
  const {project,versions,all}=await this.project(id);
  if(filterProjects(all.projects).length>=this.maxProjects)throw new DesignStoreError('projects');
  const at=this.now(),ids=new Map(versions.map(v=>[v.id,this.newId()])),copyId=this.newId();
  const copies=versions.map(v=>({...v,id:ids.get(v.id)!,projectId:copyId,parentId:v.parentId===null?null:ids.get(v.parentId)??null}));
  const copy:DesignProject={...project,id:copyId,name:cleanName(copyName(project.name).slice(0,MAX_NAME))??project.name,createdAt:at,updatedAt:at,favourite:false};
  await this.write({projects:[copy],versions:copies});
  return copy;
 }
 /** Hides the project; `restore` brings it back until it is purged (UNDO_MS later, or when a project is created). */
 async remove(id:string):Promise<void>{const {project}=await this.project(id);await this.write({projects:[{...project,deletedAt:this.now()}]});}
 async restore(id:string):Promise<DesignProject>{
  const project=(await this.all()).projects.find(p=>p.id===id);
  if(!project||project.deletedAt===null)throw new DesignStoreError('missing');
  const next={...project,deletedAt:null};await this.write({projects:[next]});return next;
 }
 /** Removes for good the projects deleted at least UNDO_MS ago (all of them with `now`), their versions and unused images. */
 async purge(all=false):Promise<number>{
  const {projects,versions}=await this.all(),at=this.now(),gone=projects.filter(p=>p.deletedAt!==null&&(all||at-p.deletedAt>=UNDO_MS)).map(p=>p.id);
  if(!gone.length)return 0;
  const dropped=versions.filter(v=>gone.includes(v.projectId)),remaining=versions.filter(v=>!gone.includes(v.projectId));
  await this.write({deleteProjects:gone,deleteVersions:dropped.map(v=>v.id),deleteImages:this.unused(dropped.flatMap(v=>[v.imageId,v.thumbId]),remaining)});
  return gone.length;
 }
 /** A new version under `parentId` (MASTER: designs from the photo, Run again as a sibling, edits as a child). */
 async addVersion(projectId:string,parentId:string,choice:DesignChoice|null,image:NewImage,thumb:NewImage,edit?:{readonly request:EditRequest;readonly mask:Uint8Array|null}):Promise<{project:DesignProject;version:DesignVersion}>{
  if(!edit&&!choice)throw new DesignStoreError('damaged');
  const {project,versions}=await this.project(projectId);
  if(!versions.some(v=>v.id===parentId))throw new DesignStoreError('missing');
  if(versions.length>=this.maxVersions)throw new DesignStoreError('versions');
  const at=Math.max(this.now(),project.updatedAt),full=this.image(image),small=this.image(thumb);
  const version:DesignVersion={id:this.newId(),projectId,parentId,number:project.nextNumber,action:edit?'edit':'design',choice,imageId:full.id,thumbId:small.id,createdAt:at,favourite:false,
   ...edit?{edit:edit.request,mask:edit.mask}:{}};
  // The card shows what the newest design was made as.
  const next:DesignProject={...project,...choice&&!edit?{mode:choice.mode,space:choice.space}:{},updatedAt:at,coverId:small.id,versions:versions.length+1,nextNumber:project.nextNumber+1};
  await this.write({projects:[next],versions:[version],images:[full,small]});
  return {project:next,version};
 }
 async favouriteVersion(projectId:string,id:string,on:boolean):Promise<DesignVersion>{
  const {versions}=await this.project(projectId),found=versions.find(v=>v.id===id);if(!found)throw new DesignStoreError('missing');
  const next={...found,favourite:on};await this.write({versions:[next]});return next;
 }
 /** Batch 4: sets (or with null clears) the 👍/👎 of a design or edit version. The photo cannot be rated. */
 async setFeedback(projectId:string,id:string,feedback:{vote:'up'|'down';reasons?:readonly FeedbackReason[]}|null):Promise<DesignVersion>{
  const {versions}=await this.project(projectId),found=versions.find(v=>v.id===id);if(!found)throw new DesignStoreError('missing');
  if(found.action==='photo')throw new DesignStoreError('root');
  const clean=feedback?cleanFeedback({vote:feedback.vote,reasons:feedback.reasons??[],at:this.now()}):null;
  if(feedback&&!clean)throw new DesignStoreError('failed');
  const next={...found,feedback:clean};await this.write({versions:[next]});return next;
 }
 /** Deletes one version; its children move to its parent; the cover becomes the newest remaining version's thumbnail. */
 async removeVersion(projectId:string,id:string):Promise<{project:DesignProject;versions:DesignVersion[]}>{
  const {project,versions,all}=await this.project(projectId),gone=versions.find(v=>v.id===id),kept=withoutVersion(versions,id);
  const moved=kept.filter(v=>versions.find(o=>o.id===v.id)?.parentId!==v.parentId),newest=[...kept].sort((a,b)=>b.number-a.number)[0]!;
  const next:DesignProject={...project,updatedAt:this.now(),versions:kept.length,coverId:newest.thumbId};
  const others=all.versions.filter(v=>v.id!==id);
  await this.write({projects:[next],versions:moved,deleteVersions:[id],deleteImages:this.unused([gone!.imageId,gone!.thumbId],others)});
  return {project:next,versions:kept};
 }
 /** The bytes of one image. */
 async picture(id:string):Promise<StoredImage>{
  let found:unknown;try{found=await this.port.image(id);}catch(e){throw problem(e,'failed');}
  if(found===undefined||found===null)throw new DesignStoreError('missing');
  if(!isStoredImage(found)||found.id!==id)throw new DesignStoreError('damaged');
  return found;
 }
}

/** In memory: for tests, and where this browser cannot keep data (the page then says designs are not kept). */
export class MemoryDesignPort implements DesignPort {
 readonly projectMap=new Map<string,unknown>();readonly versionMap=new Map<string,unknown>();readonly imageMap=new Map<string,unknown>();
 async projects(){return [...this.projectMap.values()];}
 async versions(){return [...this.versionMap.values()];}
 async image(id:string){return this.imageMap.get(id);}
 async write(w:Writes){
  for(const p of w.projects??[])this.projectMap.set(p.id,p);for(const v of w.versions??[])this.versionMap.set(v.id,v);for(const i of w.images??[])this.imageMap.set(i.id,i);
  for(const id of w.deleteProjects??[])this.projectMap.delete(id);for(const id of w.deleteVersions??[])this.versionMap.delete(id);for(const id of w.deleteImages??[])this.imageMap.delete(id);
 }
}

const STORES=['projects','versions','images'] as const;
/** IndexedDB: database `gharplan-redesign`, stores `projects`, `versions` and `images` (key `id`). */
export class IndexedDesignPort implements DesignPort {
 constructor(readonly db:IDBDatabase){db.onversionchange=()=>db.close();}
 private run<T>(mode:IDBTransactionMode,work:(tx:IDBTransaction,done:(value:T)=>void)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{
   let tx:IDBTransaction,value:T;
   try{tx=this.db.transaction(STORES,mode);}catch(e){reject(e);return;}
   tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(tx.error??new DesignStoreError('failed'));tx.onerror=()=>undefined;
   try{work(tx,v=>{value=v;});}catch(e){try{tx.abort();}catch{/* already finished */}reject(e);}
  });
 }
 private getAll(store:'projects'|'versions'){return this.run<unknown[]>('readonly',(tx,done)=>{const r=tx.objectStore(store).getAll();r.onsuccess=()=>done(r.result as unknown[]);});}
 projects(){return this.getAll('projects');}
 versions(){return this.getAll('versions');}
 image(id:string){return this.run<unknown>('readonly',(tx,done)=>{const r=tx.objectStore('images').get(id);r.onsuccess=()=>done(r.result);});}
 write(w:Writes){return this.run<void>('readwrite',tx=>{
  const projects=tx.objectStore('projects'),versions=tx.objectStore('versions'),images=tx.objectStore('images');
  for(const p of w.projects??[])projects.put(p);for(const v of w.versions??[])versions.put(v);for(const i of w.images??[])images.put(i);
  for(const id of w.deleteProjects??[])projects.delete(id);for(const id of w.deleteVersions??[])versions.delete(id);for(const id of w.deleteImages??[])images.delete(id);
 });}
}
/** Opens the device store; where this browser cannot keep data, a memory store (persistent = false) instead. */
export function openDesignProjects(factory:IDBFactory|undefined=globalThis.indexedDB,name=DB_NAME,options:StoreOptions={}):Promise<DesignProjects>{
 const memory=()=>new DesignProjects(new MemoryDesignPort(),false,options);
 return new Promise(resolve=>{
  let settled=false;const finish=(v:DesignProjects)=>{if(!settled){settled=true;resolve(v);}};
  try{
   if(!factory){finish(memory());return;}
   const request=factory.open(name,1);
   request.onupgradeneeded=()=>{const db=request.result;for(const store of STORES)if(!db.objectStoreNames.contains(store))db.createObjectStore(store,{keyPath:'id'});};
   request.onblocked=()=>finish(memory());request.onerror=()=>finish(memory());
   request.onsuccess=()=>{if(settled)request.result.close();else finish(new DesignProjects(new IndexedDesignPort(request.result),true,options));};
  }catch{finish(memory());}
 });
}
