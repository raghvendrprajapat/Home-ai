import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import {IDBFactory} from 'fake-indexeddb';
import {cleanName,defaultName,DesignProjects,DesignStoreError,filterProjects,isDesignProject,MAX_NAME,MAX_PROJECTS,MemoryDesignPort,openDesignProjects,treeOrder,UNDO_MS,withoutVersion} from './design-projects';
import type {DesignProject,DesignVersion,StoreOptions} from './design-projects';
import type {DesignChoice} from './redesign-client';

// D97 Claude-authored builder tests: the device project store over memory and over fake-indexeddb (a real IndexedDB
// implementation), plus the pure helpers. Expected values are written out by hand, not produced by the code.
const choice:DesignChoice={mode:'interior',space:'living',style:'modern',custom:'',mood:null,palette:null,strictness:'strict',elements:[],maintenance:null};
const img=(n:number)=>({jpeg:new Uint8Array([0xff,0xd8,n]),width:4,height:3});
const make=async(kind:'memory'|'IndexedDB (fake)',extra:StoreOptions={})=>{
 let clock=1000,n=0;
 const options:StoreOptions={now:()=>clock,newId:()=>`id${++n}`,...extra};
 const store=kind==='memory'?new DesignProjects(new MemoryDesignPort(),false,options):await openDesignProjects(new IDBFactory(),'test',options);
 return {store,tick:(ms:number)=>{clock+=ms;}};
};
const newProject=(store:DesignProjects,name='Living room · 7 Dec 2026')=>store.create({name,mode:'interior',space:'living',photo:img(1),thumb:img(2)});
const code=async(work:Promise<unknown>)=>{try{await work;}catch(e){return e instanceof DesignStoreError?e.code:'other';}return 'none';};

describe('helpers',()=>{
 it('names: trimmed, spaces made one, 1–80 characters',()=>{
  expect(cleanName('  My   room ')).toBe('My room');
  expect(cleanName('   ')).toBeNull();
  expect(cleanName('x'.repeat(80))).toBe('x'.repeat(80));
  expect(cleanName('x'.repeat(81))).toBeNull();
  fc.assert(fc.property(fc.string({maxLength:200}),raw=>{const name=cleanName(raw);return name===null||name.length>=1&&name.length<=MAX_NAME&&name===name.trim();}));
 });
 it('default name is "<type> · <date>"',()=>{
  expect(defaultName('Living room',Date.UTC(2026,11,7,12),'en')).toBe('Living room · 7 Dec 2026');
  expect(defaultName('x'.repeat(90),0,'en')).toHaveLength(80);
 });
 const v=(id:string,parentId:string|null,number:number):DesignVersion=>({id,projectId:'p',parentId,number,action:parentId?'design':'photo',choice:parentId?choice:null,imageId:`i-${id}`,thumbId:`t-${id}`,createdAt:number,favourite:false});
 const tree=[v('root',null,0),v('a','root',1),v('b','root',2),v('a1','a',3),v('a2','a',4),v('a1x','a1',5)];
 it('tree order: depth first, children oldest first, with depth',()=>{
  expect(treeOrder(tree).map(t=>`${t.version.id}:${t.depth}`)).toEqual(['root:0','a:1','a1:2','a1x:3','a2:2','b:1']);
 });
 it('deleting a version moves its children to its parent; the photo cannot be deleted',()=>{
  expect(withoutVersion(tree,'a').map(x=>`${x.id}<${x.parentId}`)).toEqual(['root<null','b<root','a1<root','a2<root','a1x<a1']);
  expect(()=>withoutVersion(tree,'root')).toThrow('root');
  expect(()=>withoutVersion(tree,'nope')).toThrow('missing');
 });
 it('search, mode filter and sort; deleted projects never show',()=>{
  const p=(id:string,name:string,mode:'interior'|'garden',updatedAt:number,deletedAt:number|null=null):DesignProject=>({id,name,mode,space:'',createdAt:0,updatedAt,favourite:false,deletedAt,coverId:'c',versions:1,nextNumber:1});
  const list=[p('1','Bedroom',  'interior',30),p('2','backyard plan','garden',10),p('3','Attic','interior',20),p('4','Bed gone','interior',99,5)];
  expect(filterProjects(list).map(x=>x.id)).toEqual(['1','3','2']);
  expect(filterProjects(list,{sort:'name'}).map(x=>x.id)).toEqual(['3','2','1']);
  expect(filterProjects(list,{search:' BED '}).map(x=>x.id)).toEqual(['1']);
  expect(filterProjects(list,{mode:'garden'}).map(x=>x.id)).toEqual(['2']);
 });
});

for(const kind of ['memory','IndexedDB (fake)'] as const){
 describe(`store (${kind})`,()=>{
  it('a new project has the photo as its root version; it is listed and opens again',async()=>{
   const {store}=await make(kind),{project,versions}=await newProject(store);
   expect(project).toMatchObject({name:'Living room · 7 Dec 2026',mode:'interior',space:'living',versions:1,nextNumber:1,favourite:false,deletedAt:null,coverId:'id2'});
   expect(versions).toEqual([{id:'id4',projectId:'id3',parentId:null,number:0,action:'photo',choice:null,imageId:'id1',thumbId:'id2',createdAt:1000,favourite:false}]);
   expect((await store.list()).map(p=>p.id)).toEqual(['id3']);
   expect((await store.open('id3')).versions).toHaveLength(1);
   expect((await store.picture('id1')).jpeg).toEqual(new Uint8Array([0xff,0xd8,1]));
   expect(isDesignProject(project)).toBe(true);
  });
  it('versions: numbers grow and are never reused; the cover follows the newest; delete re-parents and frees unused images',async()=>{
   const {store,tick}=await make(kind),{project,versions:[root]}=await newProject(store);
   tick(1);const a=(await store.addVersion(project.id,root!.id,choice,img(3),img(4))).version;
   tick(1);const b=(await store.addVersion(project.id,a.id,{...choice,style:'zen'},img(5),img(6)));
   expect([a.number,b.version.number,b.project.versions,b.project.coverId]).toEqual([1,2,3,b.version.thumbId]);
   const after=await store.removeVersion(project.id,a.id);
   expect(after.versions.find(v=>v.id===b.version.id)!.parentId).toBe(root!.id);
   expect([after.project.versions,after.project.coverId]).toEqual([2,b.version.thumbId]);
   expect(await code(store.picture(a.imageId))).toBe('missing');
   expect(await code(store.removeVersion(project.id,root!.id))).toBe('root');
   tick(1);expect((await store.addVersion(project.id,root!.id,choice,img(7),img(8))).version.number).toBe(3);
   expect((await store.favouriteVersion(project.id,b.version.id,true)).favourite).toBe(true);
   // D98: an edit is a child of the version it changed, with its tool and mask; it does not change the card's kind.
   const request={action:'remove' as const,item:null,itemText:'',material:null,colour:null,finish:null,keepLighting:true,level:null,density:null,lighting:null,text:'',style:null};
   const edited=await store.addVersion(project.id,b.version.id,{...choice,mode:'garden'},img(9),img(10),{request,mask:Uint8Array.from([255,4])});
   expect([edited.version.action,edited.version.parentId,edited.version.number,edited.project.mode]).toEqual(['edit',b.version.id,4,'interior']);
   const reopened=(await store.open(project.id)).versions.find(v=>v.id===edited.version.id)!;
   expect([reopened.edit,reopened.mask]).toEqual([request,Uint8Array.from([255,4])]);
   expect(await code(store.addVersion(project.id,root!.id,null,img(9),img(10)))).toBe('damaged');
   expect((await store.open(project.id)).versions.find(v=>v.id===b.version.id)!.favourite).toBe(true);
  });
  it('rename (1–80), favourite, duplicate shares images; deleting the copy keeps the original\'s images',async()=>{
   const {store,tick}=await make(kind),{project,versions:[root]}=await newProject(store);
   const a=(await store.addVersion(project.id,root!.id,choice,img(3),img(4))).version;
   expect((await store.rename(project.id,'  Ghar  ka   kamra ')).name).toBe('Ghar ka kamra');
   expect(await code(store.rename(project.id,' '))).toBe('name');
   expect((await store.favourite(project.id,true)).favourite).toBe(true);
   const copy=await store.duplicate(project.id,name=>`${name} (copy)`);
   expect(copy).toMatchObject({name:'Ghar ka kamra (copy)',favourite:false,versions:2,nextNumber:2});
   const copied=(await store.open(copy.id)).versions;
   expect(copied.map(v=>v.imageId).sort()).toEqual([a.imageId,root!.imageId].sort());
   expect(copied.find(v=>v.action==='design')!.parentId).toBe(copied.find(v=>v.action==='photo')!.id);
   await store.remove(copy.id);tick(UNDO_MS);
   expect((await store.list()).map(p=>p.id)).toEqual([project.id]);
   expect((await store.picture(a.imageId)).width).toBe(4);
   expect((await store.duplicate(project.id,()=>'x'.repeat(120))).name).toHaveLength(80);
  });
  it('delete hides at once; Undo within 10 s brings it back; after 10 s it is gone for good with its images',async()=>{
   const {store,tick}=await make(kind),{project,versions:[root]}=await newProject(store);
   await store.remove(project.id);
   expect(await store.list()).toEqual([]);
   expect(await code(store.open(project.id))).toBe('missing');
   tick(UNDO_MS-1);expect((await store.restore(project.id)).deletedAt).toBeNull();
   expect((await store.list()).map(p=>p.id)).toEqual([project.id]);
   await store.remove(project.id);tick(UNDO_MS);
   expect(await store.list()).toEqual([]);
   expect(await code(store.restore(project.id))).toBe('missing');
   expect(await code(store.picture(root!.imageId))).toBe('missing');
  });
  it('limits: at most 10 projects (a pending delete is finished by Create) and at most N versions per project',async()=>{
   const {store}=await make(kind,{maxVersions:3});
   for(let i=0;i<MAX_PROJECTS;i++)await newProject(store,`P${i}`);
   expect(await code(newProject(store,'eleven'))).toBe('projects');
   const first=(await store.list({sort:'name'}))[0]!;
   expect(await code(store.duplicate(first.id,n=>n))).toBe('projects');
   await store.remove(first.id);
   expect((await newProject(store,'eleven')).project.name).toBe('eleven');
   expect(await code(store.restore(first.id))).toBe('missing');
   const {project,versions:[root]}=await store.open((await store.list({search:'eleven'}))[0]!.id).then(o=>({project:o.project,versions:o.versions}));
   await store.addVersion(project.id,root!.id,choice,img(3),img(4));await store.addVersion(project.id,root!.id,choice,img(5),img(6));
   expect(await code(store.addVersion(project.id,root!.id,choice,img(7),img(8)))).toBe('versions');
   expect(await code(store.addVersion(project.id,'nope',choice,img(7),img(8)))).toBe('missing');
  });
 });
}
it('damaged records are skipped or refused, never half-opened; no IndexedDB gives a memory store that says so',async()=>{
 const port=new MemoryDesignPort(),store=new DesignProjects(port,false,{now:()=>1,newId:(()=>{let n=0;return ()=>`d${++n}`;})()});
 port.projectMap.set('bad',{id:'bad',name:''});port.imageMap.set('img',{id:'img',jpeg:new Uint8Array(0),width:1,height:1});
 expect(await store.list()).toEqual([]);
 expect(await code(store.picture('img'))).toBe('damaged');
 const memory=await openDesignProjects(undefined);
 expect(memory.persistent).toBe(false);
 expect((await openDesignProjects(new IDBFactory(),'real')).persistent).toBe(true);
 const quota=new DesignProjects({projects:async()=>[],versions:async()=>[],image:async()=>undefined,write:async()=>{throw new DOMException('full','QuotaExceededError');}},true);
 expect(await code(newProject(quota))).toBe('quota');
});
