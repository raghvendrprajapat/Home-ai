import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import {IDBFactory} from 'fake-indexeddb';
import {cleanFeedback,DesignProjects,DesignStoreError,FEEDBACK_REASONS,isDesignVersion,MemoryDesignPort,openDesignProjects} from './design-projects';
import type {DesignVersion,StoreOptions} from './design-projects';
import type {DesignChoice} from './redesign-client';

// Batch 4 Claude-authored builder tests: 👍/👎 result feedback kept with the version on the device (MASTER §3.11).
// Expected values are written out by hand.
const choice:DesignChoice={mode:'interior',space:'living',style:'modern',custom:'',mood:null,palette:null,strictness:'strict',elements:[],maintenance:null};
const img=(n:number)=>({jpeg:new Uint8Array([0xff,0xd8,n]),width:4,height:3});
const code=async(work:Promise<unknown>)=>{try{await work;}catch(e){return e instanceof DesignStoreError?e.code:'other';}return 'none';};

describe('cleanFeedback',()=>{
 it('keeps known reasons once, in the fixed order, only with "down"',()=>{
  expect(cleanFeedback({vote:'down',reasons:['other','layout','layout','nonsense'],at:5})).toEqual({vote:'down',reasons:['layout','other'],at:5});
  expect(cleanFeedback({vote:'up',reasons:['layout'],at:5})).toEqual({vote:'up',reasons:[],at:5});
  expect(cleanFeedback({vote:'down',at:5})).toEqual({vote:'down',reasons:[],at:5});
 });
 it('refuses anything that is not a vote with a time',()=>{
  for(const bad of [null,undefined,'up',{vote:'maybe',reasons:[],at:1},{vote:'up',reasons:[]},{vote:'up',reasons:[],at:Number.NaN}])expect(cleanFeedback(bad)).toBeNull();
 });
 it('the five reasons are those of MASTER §3.11',()=>{expect([...FEEDBACK_REASONS]).toEqual(['layout','unrealistic','style','artifacts','other']);});
 it('property: the result is null or has only known reasons, no repeats, and none for "up"',()=>{
  fc.assert(fc.property(fc.record({vote:fc.constantFrom('up','down','x'),reasons:fc.array(fc.constantFrom(...FEEDBACK_REASONS,'zzz')),at:fc.integer()}),raw=>{
   const c=cleanFeedback(raw);if(!c)return raw.vote==='x';
   expect(new Set(c.reasons).size).toBe(c.reasons.length);
   expect(c.reasons.every(r=>(FEEDBACK_REASONS as readonly string[]).includes(r))).toBe(true);
   if(c.vote==='up')expect(c.reasons).toEqual([]);
   return true;
  }));
 });
});

describe('a stored version with feedback is checked like the rest of the record',()=>{
 const base:DesignVersion={id:'a',projectId:'p',parentId:'root',number:1,action:'design',choice,imageId:'i',thumbId:'t',createdAt:1,favourite:false};
 it('older records without feedback and records with null stay valid',()=>{
  expect(isDesignVersion(base)).toBe(true);expect(isDesignVersion({...base,feedback:null})).toBe(true);
 });
 it('a clean record is valid; a damaged one is not; the photo may not carry feedback',()=>{
  expect(isDesignVersion({...base,feedback:{vote:'down',reasons:['style'],at:2}})).toBe(true);
  expect(isDesignVersion({...base,feedback:{vote:'down',reasons:['style','layout'],at:2}})).toBe(false); // not in the fixed order
  expect(isDesignVersion({...base,feedback:{vote:'up',reasons:['style'],at:2}})).toBe(false);
  expect(isDesignVersion({...base,feedback:{vote:'meh',reasons:[],at:2}})).toBe(false);
  expect(isDesignVersion({...base,id:'root',parentId:null,action:'photo',choice:null,feedback:{vote:'up',reasons:[],at:2}})).toBe(false);
 });
});

describe.each(['memory','IndexedDB (fake)'] as const)('setFeedback over %s',kind=>{
 const make=async()=>{
  let clock=1000,n=0;const options:StoreOptions={now:()=>clock,newId:()=>`id${++n}`};
  const store=kind==='memory'?new DesignProjects(new MemoryDesignPort(),false,options):await openDesignProjects(new IDBFactory(),'fb',options);
  const {project,versions}=await store.create({name:'Room',mode:'interior',space:'living',photo:img(1),thumb:img(2)});
  const root=versions[0]!;clock+=5;const design=(await store.addVersion(project.id,root.id,choice,img(3),img(4))).version;clock+=5;
  return {store,project,root,design,tick:(ms:number)=>{clock+=ms;}};
 };
 it('saves 👍, then 👎 with reasons, then clears; every change is kept after opening again',async()=>{
  const {store,project,design,tick}=await make();
  tick(10);expect((await store.setFeedback(project.id,design.id,{vote:'up'})).feedback).toEqual({vote:'up',reasons:[],at:1020});
  tick(10);await store.setFeedback(project.id,design.id,{vote:'down',reasons:['artifacts','layout']});
  expect((await store.open(project.id)).versions.find(v=>v.id===design.id)!.feedback).toEqual({vote:'down',reasons:['layout','artifacts'],at:1030});
  await store.setFeedback(project.id,design.id,null);
  expect((await store.open(project.id)).versions.find(v=>v.id===design.id)!.feedback).toBeNull();
 });
 it('the photo cannot be rated and an unknown version is "missing"',async()=>{
  const {store,project,root}=await make();
  expect(await code(store.setFeedback(project.id,root.id,{vote:'up'}))).toBe('root');
  expect(await code(store.setFeedback(project.id,'nope',{vote:'up'}))).toBe('missing');
 });
 it('rating changes nothing else in the version or the project',async()=>{
  const {store,project,design}=await make();
  const before=await store.open(project.id);
  const after=await store.setFeedback(project.id,design.id,{vote:'down',reasons:['other']});
  expect({...after,feedback:undefined}).toEqual({...design,feedback:undefined});
  expect((await store.open(project.id)).project).toEqual(before.project);
 });
});
