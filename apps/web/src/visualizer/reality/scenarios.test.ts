import {describe,expect,expectTypeOf,it} from 'vitest';
import type {LayerChange} from '../layers';
import {addChange,changesFromLayers,editChange,mergeProposals,planned} from './changes';
import type {PlanChange,Proposal} from './changes';
import {review} from './feasibility';
import type {Warning} from './feasibility';
import {enforce} from './guide';
import type {Guide,GuideMaterial,GuideTask} from './guide';
import {areaOf,EMPTY_ROOM,EMPTY_SIZE,fits,fromFeetInches} from './measure';
import type {ChangeSize,Length,MeasureSource,Room} from './measure';
import {PHASES} from './model';
import {ALTERNATIVES,chosenAlternative,tierPlan} from './options';
import type {Alternative} from './options';
import {emptyPlan,isPlanRecord} from './plan-record';
import type {InspirationReading,PlanRecord} from './plan-record';
import {progress,progressItems} from './progress';
import {guidePayload,readAnalysis,readGuide,readInspiration} from './reality-client';

/*
 * D109 "Make this design a reality": the 12 product-spec scenarios, end to end through the real pure functions, the
 * way RealityPlanner wires them (Visualizer layers → change list → customer edits / AI proposals → measurements →
 * review → tier plan → guide payload → AI guide → safety pass → progress).
 *
 * Builder-side scenario tests written by a helper agent (Claude). They are NOT independent fixtures. No real AI is
 * called: every AI answer here is a hand-written fake body passed through the app's own readers (readAnalysis,
 * readInspiration, readGuide). Every expected number is computed by hand in the comments, never by the code under test.
 * 1 ft = 304.8 mm, 1 in = 25.4 mm, 1 sq ft = 92 903.04 mm².
 */

// ---------- helpers (mirroring the app's wiring) ----------
const layer=(over:Partial<LayerChange>&Pick<LayerChange,'target'>):LayerChange=>({kind:'pattern',material:'m_tile_vitrified',colour:null,label:'',ai:false,...over});
/** Visualizer ids exactly like RealityPlanner: v1, v2… */
const fromLayers=(layers:readonly LayerChange[]):PlanChange[]=>{let n=0;return changesFromLayers(layers,()=>`v${++n}`);};
/** Ids for AI / customer-added changes: c1, c2… */
const counter=(prefix='c')=>{let n=0;return ()=>`${prefix}${++n}`;};
const len=(mm:number,source:MeasureSource='customer'):Length=>({mm,source});
const ftIn=(feet:number,inches=0):number=>{const mm=fromFeetInches(feet,inches);if(mm===null)throw new Error(`bad length ${feet}'${inches}"`);return mm;};
const size=(over:Partial<ChangeSize>):ChangeSize=>({...EMPTY_SIZE,...over});
const keys=(ws:readonly Warning[])=>ws.map(w=>`${w.level}:${w.key}:${w.changeId??'-'}`);
const ids=(xs:readonly {id:string}[])=>xs.map(x=>x.id);

/** A task as the (fake) AI writes it; every field the server returns. */
const aiTask=(id:string,over:Record<string,unknown>={})=>({id,changeIds:[],general:null,phase:'C',title:id,why:'',where:'',materials:[],tools:[],prep:[],steps:[],
 help:'diy',helpWhy:'',dependsOn:[],output:'',checklist:[],cautions:[],electrician:false,...over});
/** The AI guide answer → readGuide (format check) → enforce (the app's safety pass), as the planner shows it. */
function shownGuide(tasks:readonly Record<string,unknown>[],changes:readonly PlanChange[]):Guide{
 const read=readGuide({ok:true,step:'guide',tasks},'en',1_000);
 expect(read).not.toBeNull();
 return enforce(read!,changes);
}
/** Materials the Materials section lists: every material of every shown task. */
const materialsShown=(g:Guide)=>g.tasks.flatMap(t=>t.materials.map(m=>m.name));
/** The guide stays connected to the design: every non-general task links only to confirmed change ids of this design. */
function expectConnected(g:Guide,changes:readonly PlanChange[]){
 const confirmed=new Set(changes.filter(c=>c.state==='confirmed').map(c=>c.id));
 for(const t of g.tasks){
  if(t.general===null)expect(t.changeIds.length).toBeGreaterThan(0);
  for(const id of t.changeIds)expect(confirmed.has(id)).toBe(true);
 }
}
/** Phase A before B before C before D, and every in-phase dependency on a shown task comes first. */
function expectSensibleOrder(g:Guide){
 const p=g.tasks.map(t=>PHASES.indexOf(t.phase));
 for(let i=1;i<p.length;i++)expect(p[i]!).toBeGreaterThanOrEqual(p[i-1]!);
 const pos=new Map(g.tasks.map((t,i)=>[t.id,i]));
 for(const t of g.tasks)for(const d of t.dependsOn){
  const j=pos.get(d);
  if(j!==undefined&&g.tasks[j]!.phase===t.phase)expect(j).toBeLessThan(pos.get(t.id)!);
 }
}

// =====================================================================================================================
describe('Scenario 1: only wall paint changes',()=>{
 const layers=[layer({target:'wall',kind:'paint',material:'m_paint_blue',colour:'#3366cc',label:'  Calm   blue walls '})];
 // Room: 12 ft × 10 ft, 9 ft high. Walls painted all round: 12+10+12+10 = 44 ft = 13 411.2 → 13 411 mm; height 9 ft = 2 743.2 → 2 743 mm.
 // Openings: door 900 × 2100 = 1 890 000 mm², window 1200 × 1200 = 1 440 000 mm² → 3 330 000 mm².
 // Wall area = 13 411 × 2 743 − 3 330 000 = 36 786 373 − 3 330 000 = 33 456 373 mm² = 360.12 sq ft → 360.
 const room:Room={length:len(3658),width:len(3048),height:len(2743)};
 const sizes={v1:size({width:len(13411),openings:[{width:900,height:2100},{width:1200,height:1200}]})};

 it('one confirmed, certain change from the Visualizer: paint on the wall, essential',()=>{
  const changes=fromLayers(layers);
  expect(changes).toEqual([{id:'v1',kind:'paint',target:'wall',existing:'',desired:'Calm blue walls',source:'visualizer',confidence:'certain',state:'confirmed',
   priority:'essential',material:'m_paint_blue',colour:'#3366cc'}]);
  expect(planned(changes)).toHaveLength(1);
 });
 it('feet-inches become whole millimetres (hand values)',()=>{
  expect(ftIn(44)).toBe(13411);
  expect(ftIn(9)).toBe(2743);
  expect(ftIn(12)).toBe(3658);
  expect(ftIn(10)).toBe(3048);
 });
 it('wall area subtracts the door and window; customer-measured',()=>{
  const changes=fromLayers(layers);
  expect(areaOf(changes[0]!,room,sizes.v1)).toEqual({kind:'area',mm2:33_456_373,source:'customer'});
 });
 it('review: only the wall-surface check, nothing missing, no professional, no conflict',()=>{
  expect(keys(review(fromLayers(layers),room,sizes,[]))).toEqual(['check:wallSurface:v1']);
 });
 it('tier plan and guide payload: paint is done now, emulsion for balanced, 360 sq ft, nothing kept',()=>{
  const changes=fromLayers(layers);
  expect(tierPlan('balanced',changes)).toEqual([{changeId:'v1',now:true,alternative:{id:'emulsion',cost:'medium'}}]);
  expect(guidePayload(changes,room,sizes,'balanced',{})).toEqual({
   changes:[{id:'v1',kind:'paint',target:'wall',existing:'',desired:'Calm blue walls',areaSqFt:360,level:'emulsion'}],
   keep:[],
   // 3658/304.8 = 12.0013 → 12; 3048/304.8 = 10; 2743/304.8 = 8.9993 → 9.0
   roomFt:{length:12,width:10,height:9},tier:'balanced'});
 });
 it('fake AI guide: unrelated task dropped, help kept at diy, order A→B→C→D, materials only from paint/general tasks',()=>{
  const changes=fromLayers(layers);
  const g=shownGuide([
   aiTask('t5',{general:'inspect',phase:'D',title:'Check the finish'}),
   aiTask('t3',{changeIds:['v1'],phase:'C',title:'Paint the walls',materials:[{name:'Emulsion paint',purpose:'Finish coat'}],steps:['Two coats'],dependsOn:['t4']}),
   aiTask('t6',{changeIds:['ghost'],phase:'C',title:'Tile the floor',materials:[{name:'Tile adhesive',purpose:'Floor tiles'}]}),
   aiTask('t1',{general:'measure',phase:'A'}),
   aiTask('t4',{general:'prepare',phase:'B',materials:[{name:'Wall putty',purpose:'Fill cracks'}]}),
   aiTask('t2',{general:'protect',phase:'A'}),
  ],changes);
  expect(ids(g.tasks)).toEqual(['t1','t2','t4','t3','t5']);
  expect(g.tasks.find(t=>t.id==='t3')!.help).toBe('diy');
  expect(materialsShown(g)).toEqual(['Wall putty','Emulsion paint']);
  expectConnected(g,changes);expectSensibleOrder(g);
 });
 it('progress: one item per shown task; a tick on a dropped task does not count',()=>{
  const changes=fromLayers(layers);
  const g=shownGuide([aiTask('t1',{general:'measure',phase:'A'}),aiTask('t2',{changeIds:['v1']}),aiTask('t3',{changeIds:['nope']})],changes);
  const items=progressItems(changes,g);
  expect(ids(items)).toEqual(['t:t1','t:t2']);
  expect(progress(items,{'t:t1':true,'t:t3':true})).toEqual({done:1,total:2,percent:50});
  // Without a guide: fixed milestones around the one planned change.
  expect(ids(progressItems(changes,null))).toEqual(['m:measure','m:materials','m:protect','c:v1','m:inspect']);
 });
});

// =====================================================================================================================
describe('Scenario 2: only flooring changes',()=>{
 const layers=[layer({target:'floor',material:'m_tile_vitrified',label:'Grey vitrified tiles'})];
 // Floor 12 ft × 10 ft = 3658 mm × 3048 mm = 11 149 584 mm² = 120.01 sq ft → 120.
 const room:Room={length:len(3658),width:len(3048),height:null};

 it('a floor pattern layer becomes floor-tiles, essential; wood on the floor becomes wood-flooring',()=>{
  expect(fromLayers(layers).map(c=>[c.kind,c.target,c.priority])).toEqual([['floor-tiles','floor','essential']]);
  expect(fromLayers([layer({target:'floor',material:'m_wood_oak'})])[0]!.kind).toBe('wood-flooring');
  expect(fromLayers([layer({target:'floor',material:'m_marble_white'})])[0]!.kind).toBe('marble-look');
 });
 it('floor area needs only room length and width (no height), 11 149 584 mm²',()=>{
  const [c]=fromLayers(layers);
  expect(areaOf(c!,room,undefined)).toEqual({kind:'area',mm2:11_149_584,source:'customer'});
 });
 it('the area is labelled by its weakest source: professional only when both lengths are professional',()=>{
  const [c]=fromLayers(layers);
  expect(areaOf(c!,{...room,length:len(3658,'professional')},undefined)).toMatchObject({source:'customer'});
  expect(areaOf(c!,{...room,length:len(3658,'professional'),width:len(3048,'professional')},undefined)).toMatchObject({source:'professional'});
 });
 it('review: only the floor-level check',()=>{
  expect(keys(review(fromLayers(layers),room,{},[]))).toEqual(['check:floorLevel:v1']);
 });
 it('payload: 120 sq ft, vitrified-floor level for balanced; height not needed',()=>{
  expect(guidePayload(fromLayers(layers),room,{},'balanced',{})).toEqual({
   changes:[{id:'v1',kind:'floor-tiles',target:'floor',existing:'',desired:'Grey vitrified tiles',areaSqFt:120,level:'vitrified-floor'}],
   keep:[],roomFt:{length:12,width:10,height:null},tier:'balanced'});
 });
 it('fake AI guide says flooring is DIY: the app raises it to pro-recommended',()=>{
  const changes=fromLayers(layers);
  const g=shownGuide([aiTask('t1',{changeIds:['v1'],help:'diy',materials:[{name:'Tile adhesive',purpose:'Bond tiles'}],steps:['Lay tiles']})],changes);
  expect(g.tasks[0]!.help).toBe('pro-recommended');
  expect(g.tasks[0]!.steps).toEqual(['Lay tiles']);
  expect(materialsShown(g)).toEqual(['Tile adhesive']);
  expectConnected(g,changes);
 });
});

// =====================================================================================================================
describe('Scenario 3: only laminate changes',()=>{
 const door=layer({target:'door',material:'m_laminate_walnut',label:'Walnut laminate door'});
 const wardrobe=layer({target:'wardrobe',material:'m_laminate_white',label:'White laminate wardrobe'});
 // Door front 3 ft × 7 ft = 914 mm × 2134 mm (914.4 → 914, 2133.6 → 2134) = 1 950 476 mm² = 20.99 sq ft → 21.
 // Wardrobe front 6 ft × 7 ft = 1829 × 2134 = 3 903 086 mm² = 42.01 sq ft → 42.
 const sizes={v1:size({width:len(914),height:len(2134)}),v2:size({width:len(1829),height:len(2134)})};

 it('a door laminate layer becomes laminate; a wood pattern on a door too; a wardrobe layer becomes wardrobe-finish',()=>{
  expect(fromLayers([door,wardrobe]).map(c=>[c.id,c.kind,c.target,c.priority])).toEqual([['v1','laminate','door','optional'],['v2','wardrobe-finish','wardrobe','optional']]);
  expect(fromLayers([layer({target:'door',material:'m_wood_teak'})])[0]!.kind).toBe('laminate');
 });
 it('front areas from the customer front sizes; room size not needed',()=>{
  const [d,w]=fromLayers([door,wardrobe]);
  expect(areaOf(d!,EMPTY_ROOM,sizes.v1)).toEqual({kind:'area',mm2:1_950_476,source:'customer'});
  expect(areaOf(w!,EMPTY_ROOM,sizes.v2)).toEqual({kind:'area',mm2:3_903_086,source:'customer'});
  expect(guidePayload([d!,w!],EMPTY_ROOM,sizes,'balanced',{}).changes.map(c=>[c.id,c.areaSqFt,c.level]))
   .toEqual([['v1',21,'textured-laminate'],['v2',42,'new-shutters']]);
 });
 it('review: carpentry checks; a front without sizes asks for width and height',()=>{
  const changes=fromLayers([door,wardrobe]);
  expect(keys(review(changes,EMPTY_ROOM,sizes,[]))).toEqual(['check:carpentry:v1','check:carpentry:v2']);
  const missing=review(changes,EMPTY_ROOM,{},[]).filter(w=>w.key==='measure');
  expect(missing.map(w=>[w.changeId,w.detail])).toEqual([['v1','width,height'],['v2','width,height']]);
 });
 it('laminate is optional: budget lists it as "can wait", balanced does it now',()=>{
  const changes=fromLayers([door]);
  expect(tierPlan('budget',changes)).toEqual([{changeId:'v1',now:false,alternative:{id:'basic-laminate',cost:'lower'}}]);
  expect(tierPlan('balanced',changes)[0]!.now).toBe(true);
 });
 it('fake AI guide for laminate: diy raised to pro-recommended; only laminate materials',()=>{
  const changes=fromLayers([door]);
  const g=shownGuide([aiTask('t1',{changeIds:['v1'],materials:[{name:'Laminate sheet',purpose:'Door face'},{name:'Contact adhesive',purpose:'Fix sheet'}]}),
   aiTask('t2',{changeIds:['v9'],materials:[{name:'Paint',purpose:'Walls'}]})],changes);
  expect(g.tasks.map(t=>[t.id,t.help])).toEqual([['t1','pro-recommended']]);
  expect(materialsShown(g)).toEqual(['Laminate sheet','Contact adhesive']);
  expectConnected(g,changes);
 });
});

// =====================================================================================================================
describe('Scenario 4: flooring and wall paint together',()=>{
 const layers=[layer({target:'wall',kind:'paint',material:'m_paint_cream',colour:'#f5e6c8',label:'Cream walls'}),layer({target:'floor',material:'m_tile_vitrified',label:'Grey tiles'})];
 // Walls 44 ft × 9 ft, no openings: 13 411 × 2 743 = 36 786 373 mm² = 395.97 sq ft → 396. Floor 12 × 10 ft → 120 sq ft.
 const room:Room={length:len(3658),width:len(3048),height:len(2743)};
 const sizes={v1:size({width:len(13411)})};

 it('two confirmed changes in layer order',()=>{
  expect(fromLayers(layers).map(c=>[c.id,c.kind,c.state])).toEqual([['v1','paint','confirmed'],['v2','floor-tiles','confirmed']]);
 });
 it('payload carries both areas and the budget levels',()=>{
  expect(guidePayload(fromLayers(layers),room,sizes,'budget',{}).changes.map(c=>[c.id,c.kind,c.areaSqFt,c.level]))
   .toEqual([['v1','paint',396,'distemper'],['v2','floor-tiles',120,'ceramic-floor']]);
  expect(tierPlan('budget',fromLayers(layers)).map(l=>l.now)).toEqual([true,true]);
 });
 it('review: wall-surface and floor-level checks only',()=>{
  expect(keys(review(fromLayers(layers),room,sizes,[]))).toEqual(['check:wallSurface:v1','check:floorLevel:v2']);
 });
 it('guide order: floor (heavier, rank 3) before paint (rank 4) when the AI gives no dependency',()=>{
  const changes=fromLayers(layers);
  const g=shownGuide([aiTask('paint',{changeIds:['v1']}),aiTask('floor',{changeIds:['v2']}),aiTask('m',{general:'measure',phase:'A'}),aiTask('i',{general:'inspect',phase:'D'})],changes);
  expect(ids(g.tasks)).toEqual(['m','floor','paint','i']);
  expectSensibleOrder(g);expectConnected(g,changes);
 });
 it('guide order: an in-phase dependency from the AI wins over the rank',()=>{
  const changes=fromLayers(layers);
  const g=shownGuide([aiTask('floor',{changeIds:['v2'],dependsOn:['paint']}),aiTask('paint',{changeIds:['v1']})],changes);
  expect(ids(g.tasks)).toEqual(['paint','floor']);
  expectSensibleOrder(g);
 });
 it('customer corrects the floor to marble-look: tier plan and payload follow the correction',()=>{
  const changes=editChange(fromLayers(layers),'v2',{kind:'marble-look'});
  expect(tierPlan('balanced',changes)[1]).toEqual({changeId:'v2',now:true,alternative:{id:'large-marble-look',cost:'medium'}});
  expect(guidePayload(changes,room,sizes,'balanced',{}).changes[1]).toEqual({id:'v2',kind:'marble-look',target:'floor',existing:'',desired:'Grey tiles',areaSqFt:120,level:'large-marble-look'});
 });
});

// =====================================================================================================================
describe('Scenario 5: customer retains all existing furniture',()=>{
 const layers=[layer({target:'wall',kind:'paint',material:'m_paint_blue',colour:'#3366cc',label:'Blue walls'}),
  layer({target:'furniture',material:'m_fabric_grey',label:'Grey sofa'}),layer({target:'furniture',material:'m_wood_oak',label:'Oak table'})];
 const keepFurniture=(cs:PlanChange[])=>editChange(editChange(cs,'v2',{state:'retained'}),'v3',{state:'retained'});

 it('the furniture layers become furniture changes; once kept as they are, only the paint is planned',()=>{
  const changes=keepFurniture(fromLayers(layers));
  expect(changes.map(c=>[c.id,c.kind,c.state])).toEqual([['v1','paint','confirmed'],['v2','furniture','retained'],['v3','furniture','retained']]);
  expect(ids(planned(changes))).toEqual(['v1']);
 });
 it('an AI proposal for the kept furniture is not added again (only fills the empty "existing" words)',()=>{
  const ai=readAnalysis({changes:[{kind:'furniture',target:'furniture',existing:'old brown sofa',desired:'grey sofa',confidence:'high'}]});
  const merged=mergeProposals(keepFurniture(fromLayers(layers)),ai.proposals,counter());
  expect(merged).toHaveLength(3);
  expect(merged.map(c=>c.state)).toEqual(['confirmed','retained','retained']);
  expect(ids(planned(merged))).toEqual(['v1']);
 });
 it('review and tier plans never mention the kept furniture',()=>{
  const changes=keepFurniture(fromLayers(layers));
  const ws=review(changes,EMPTY_ROOM,{},[]);
  expect(ws.some(w=>w.changeId==='v2'||w.changeId==='v3')).toBe(false);
  for(const tier of ['budget','balanced','premium'] as const)expect(tierPlan(tier,changes).map(l=>l.changeId)).toEqual(['v1']);
 });
 it('guide payload sends the furniture under "keep", never as a change',()=>{
  const p=guidePayload(keepFurniture(fromLayers(layers)),EMPTY_ROOM,{},'premium',{});
  expect(p.changes.map(c=>c.id)).toEqual(['v1']);
  expect(p.keep).toEqual([{kind:'furniture',target:'furniture'},{kind:'furniture',target:'furniture'}]);
 });
 it('fake AI guide: a task only for kept furniture is dropped; a shared task keeps only the paint link',()=>{
  const changes=keepFurniture(fromLayers(layers));
  const g=shownGuide([aiTask('sofa',{changeIds:['v2'],phase:'D',materials:[{name:'Sofa fabric',purpose:'Reupholster'}]}),
   aiTask('table',{changeIds:['v3'],phase:'D',materials:[{name:'Varnish',purpose:'Table top'}]}),
   aiTask('both',{changeIds:['v1','v2'],materials:[{name:'Emulsion paint',purpose:'Walls'}]})],changes);
  expect(g.tasks.map(t=>[t.id,t.changeIds])).toEqual([['both',['v1']]]);
  expect(materialsShown(g)).toEqual(['Emulsion paint']);
  expectConnected(g,changes);
 });
 it('progress without a guide has no item for kept furniture',()=>{
  expect(ids(progressItems(keepFurniture(fromLayers(layers)),null))).toEqual(['m:measure','m:materials','m:protect','c:v1','m:inspect']);
 });
});

// =====================================================================================================================
describe('Scenario 6: budget-friendly alternative requested',()=>{
 const layers=[layer({target:'wall',kind:'paint',material:'m_paint_blue',colour:'#3366cc'}),layer({target:'floor',material:'m_tile_vitrified'}),
  layer({target:'wardrobe',material:'m_laminate_white'}),layer({target:'wall',kind:'picture',material:'upload'})];

 it('budget: essentials now at the lower level; optional and cosmetic work can wait',()=>{
  const changes=fromLayers(layers);
  expect(changes.map(c=>[c.kind,c.priority])).toEqual([['paint','essential'],['floor-tiles','essential'],['wardrobe-finish','optional'],['decor','cosmetic']]);
  expect(tierPlan('budget',changes)).toEqual([
   {changeId:'v1',now:true,alternative:{id:'distemper',cost:'lower'}},
   {changeId:'v2',now:true,alternative:{id:'ceramic-floor',cost:'lower'}},
   {changeId:'v3',now:false,alternative:{id:'laminate-refacing',cost:'lower'}},
   {changeId:'v4',now:false,alternative:null}]);
 });
 it('paint is always done now, even when the customer marks it cosmetic',()=>{
  const changes=editChange(fromLayers(layers),'v1',{priority:'cosmetic'});
  expect(tierPlan('budget',changes)[0]!.now).toBe(true);
 });
 it('a customer marking the wardrobe essential pulls it into the budget plan (correction respected)',()=>{
  const changes=editChange(fromLayers(layers),'v3',{priority:'essential'});
  expect(tierPlan('budget',changes)[2]!.now).toBe(true);
 });
 it('the customer choice overrides the tier; an unknown choice falls back to the tier level',()=>{
  const changes=fromLayers(layers);
  expect(chosenAlternative(changes[1]!,'budget','vitrified-floor')).toEqual({id:'vitrified-floor',cost:'medium'});
  expect(chosenAlternative(changes[1]!,'budget','gold-floor')).toEqual({id:'ceramic-floor',cost:'lower'});
  expect(chosenAlternative(changes[3]!,'budget',undefined)).toBeNull();
  expect(guidePayload(changes,EMPTY_ROOM,{},'budget',{v2:'vitrified-floor',v3:'nonsense'}).changes.map(c=>c.level))
   .toEqual(['distemper','vitrified-floor','laminate-refacing','']);
 });
 it('costs are relative words only: no prices, no numbers',()=>{
  const all:Alternative[]=Object.values(ALTERNATIVES).flatMap(l=>[...(l??[])]);
  expect(all.length).toBeGreaterThan(0);
  for(const a of all){
   expect(Object.keys(a).sort()).toEqual(['cost','id']);
   expect(['lower','medium','higher']).toContain(a.cost);
   expect(a.id).not.toMatch(/\d/);
  }
 });
});

// =====================================================================================================================
describe('Scenario 7: premium alternative requested',()=>{
 const layers=[layer({target:'wall',kind:'paint',material:'m_paint_blue',colour:'#3366cc'}),layer({target:'floor',material:'m_tile_vitrified'}),
  layer({target:'wardrobe',material:'m_laminate_white'}),layer({target:'wall',kind:'picture',material:'upload'})];

 it('premium: everything now, at the higher level',()=>{
  expect(tierPlan('premium',fromLayers(layers))).toEqual([
   {changeId:'v1',now:true,alternative:{id:'premium-emulsion',cost:'higher'}},
   {changeId:'v2',now:true,alternative:{id:'large-vitrified',cost:'higher'}},
   {changeId:'v3',now:true,alternative:{id:'new-wardrobe',cost:'higher'}},
   {changeId:'v4',now:true,alternative:null}]);
 });
 it('premium payload levels; the customer can still pick a cheaper paint',()=>{
  const p=guidePayload(fromLayers(layers),EMPTY_ROOM,{},'premium',{v1:'distemper'});
  expect(p.tier).toBe('premium');
  expect(p.changes.map(c=>c.level)).toEqual(['distemper','large-vitrified','new-wardrobe','']);
 });
 it('premium does not change the design: same change ids and kinds as the budget plan',()=>{
  const changes=fromLayers(layers);
  expect(tierPlan('premium',changes).map(l=>l.changeId)).toEqual(tierPlan('budget',changes).map(l=>l.changeId));
  expect(guidePayload(changes,EMPTY_ROOM,{},'premium',{}).changes.map(c=>c.kind)).toEqual(['paint','floor-tiles','wardrobe-finish','decor']);
 });
 it('the plan record keeps the premium tier and is valid',()=>{
  const rec:PlanRecord={...emptyPlan(null,fromLayers(layers),5),tier:'premium',choices:{v1:'distemper'}};
  expect(isPlanRecord(rec)).toBe(true);
 });
});

// =====================================================================================================================
describe('Scenario 8: incomplete room measurements',()=>{
 const layers=[layer({target:'wall',kind:'paint',material:'m_paint_blue',colour:'#3366cc'}),layer({target:'floor',material:'m_tile_vitrified'}),
  layer({target:'wardrobe',material:'m_laminate_white'}),layer({target:'ceiling',kind:'paint',material:'custom',colour:'#ffffff'})];
 // Only the room length (12 ft = 3658 mm) and the wardrobe width (6 ft = 1829 mm) are known.
 const room:Room={length:len(3658),width:null,height:null};
 const sizes={v1:size({}),v3:size({width:len(1829)})};

 it('unusable typed lengths are refused, never guessed',()=>{
  expect(fromFeetInches(10,12)).toBeNull(); // inches must be < 12
  expect(fromFeetInches(-1,0)).toBeNull();
  expect(fromFeetInches(0,0)).toBeNull();
  expect(fromFeetInches(100,0)).toBeNull(); // 30 480 mm > 30 m
  expect(fromFeetInches(Number.NaN,0)).toBeNull();
  expect(fromFeetInches(98,5)).toBe(29997); // 29 870.4 + 127 = 29 997.4 → 29 997
 });
 it('each area says exactly what is missing',()=>{
  const [paint,floor,wardrobe,ceiling]=fromLayers(layers);
  expect(areaOf(paint!,room,sizes.v1)).toEqual({kind:'missing',need:['width','room-height']});
  expect(areaOf(floor!,room,undefined)).toEqual({kind:'missing',need:['room-width']});
  expect(areaOf(wardrobe!,room,sizes.v3)).toEqual({kind:'missing',need:['height']});
  // Paint on the ceiling is measured like the ceiling: room length × width.
  expect(areaOf(ceiling!,room,undefined)).toEqual({kind:'missing',need:['room-width']});
 });
 it('review lists a "measure" check per incomplete change with what is missing',()=>{
  const m=review(fromLayers(layers),room,sizes,[]).filter(w=>w.key==='measure');
  expect(m.map(w=>[w.level,w.changeId,w.detail])).toEqual([['check','v1','width,room-height'],['check','v2','room-width'],['check','v3','height'],['check','v4','room-width']]);
 });
 it('guide payload sends null areas (never an estimate) and null room sides',()=>{
  const p=guidePayload(fromLayers(layers),room,sizes,'balanced',{});
  expect(p.changes.map(c=>c.areaSqFt)).toEqual([null,null,null,null]);
  expect(p.roomFt).toEqual({length:12,width:null,height:null});
 });
 it('nothing measured at all: every room side null',()=>{
  expect(guidePayload(fromLayers(layers),EMPTY_ROOM,{},'balanced',{}).roomFt).toEqual({length:null,width:null,height:null});
 });
 it('once the customer completes the sizes, the measure checks disappear and areas appear',()=>{
  // Width 10 ft (3048), height 9 ft (2743); walls 44 ft (13 411); wardrobe 6 × 7 ft (1829 × 2134).
  const full:Room={length:len(3658),width:len(3048),height:len(2743)};
  const fullSizes={v1:size({width:len(13411)}),v3:size({width:len(1829),height:len(2134)})};
  const changes=fromLayers(layers);
  expect(review(changes,full,fullSizes,[]).filter(w=>w.key==='measure')).toEqual([]);
  // 396 (walls), 120 (floor), 42 (wardrobe front), 120 (ceiling 12 × 10 ft)
  expect(guidePayload(changes,full,fullSizes,'balanced',{}).changes.map(c=>c.areaSqFt)).toEqual([396,120,42,120]);
 });
});

// =====================================================================================================================
describe('Scenario 9: low-quality inspiration image',()=>{
 it('garbage colours and empty materials give empty lists and no style, never invented values',()=>{
  const r=readInspiration({colours:['blue','#12345','#GGGGGG','',' ',42,null,{hex:'#aabbcc'}],materials:['','   ',7,null,{name:'tile'}],style:42});
  expect(r).toEqual({colours:[],materials:[],style:''});
 });
 it('a blank answer (nothing recognised) also reads as empty',()=>{
  expect(readInspiration({})).toEqual({colours:[],materials:[],style:''});
  expect(readInspiration({colours:'#aabbcc',materials:'marble',style:'   '})).toEqual({colours:[],materials:[],style:''});
 });
 it('only the real values of a partly readable answer are kept (colours lower-cased, at most 6)',()=>{
  const valid=['#aabbcc','#112233','#445566','#778899','#aaaaaa','#bbbbbb','#cccccc'];
  const r=readInspiration({colours:['#AABBCC','nope','#112233','#445566','#778899','#aaaaaa','#bbbbbb','#cccccc'],materials:['  Matte tiles ',''],style:' Warm minimal '});
  expect(r.colours.slice(0,4)).toEqual(['#aabbcc','#112233','#445566','#778899']);
  expect(r.colours.length).toBeLessThanOrEqual(6);
  for(const c of r.colours)expect(valid).toContain(c);
  expect(r.materials).toEqual(['Matte tiles']);
  expect(r.style).toBe('Warm minimal');
 });
 it('an empty reading is stored with the plan and does not add or change any planned work',()=>{
  const changes=fromLayers([layer({target:'wall',kind:'paint',material:'m_paint_blue',colour:'#3366cc'})]);
  const reading:InspirationReading=readInspiration({colours:['??'],materials:[''],style:''});
  const rec:PlanRecord={...emptyPlan(null,changes,1),inspiration:{jpeg:new Uint8Array([0xff,0xd8,0xff,0xd9]),reading}};
  expect(isPlanRecord(rec)).toBe(true);
  expect(rec.changes).toEqual(changes);
  expect(Object.keys(guidePayload(rec.changes,rec.room,rec.sizes,rec.tier,rec.choices)).sort()).toEqual(['changes','keep','roomFt','tier']);
 });
});

// =====================================================================================================================
describe('Scenario 10: AI cannot confidently identify a visible material',()=>{
 const layers=[layer({target:'wall',kind:'paint',material:'m_paint_blue',colour:'#3366cc'})];
 const answer={changes:[
  {kind:'wall-tiles',target:'wall',existing:'unclear glossy surface',desired:'matte tiles',confidence:'low'},
  {kind:'floor-tiles',target:'floor',existing:'?',desired:'',confidence:'very sure'},
  {kind:'cabinet-finish',target:'cabinet',existing:'',desired:'',confidence:'certain'},
 ],notes:[]};

 it('the low-confidence proposal arrives as proposed / low / from the AI; garbage confidences are never shown as confident',()=>{
  const a=readAnalysis(answer);
  for(const p of a.proposals)if(p.kind!=='wall-tiles')expect(p.confidence).toBe('low');
  const merged=mergeProposals(fromLayers(layers),a.proposals,counter());
  const c1=merged.find(c=>c.id==='c1')!;
  expect([c1.kind,c1.state,c1.confidence,c1.source,c1.existing]).toEqual(['wall-tiles','proposed','low','ai','unclear glossy surface']);
  expect(merged.filter(c=>c.source==='ai').every(c=>c.state==='proposed'&&c.confidence==='low')).toBe(true);
 });
 it('mergeProposals treats an unknown or "certain" AI confidence as low',()=>{
  const odd=[{kind:'floor-tiles',target:'floor',existing:'',desired:'',confidence:'very sure'},{kind:'ceiling',target:'ceiling',existing:'',desired:'',confidence:'certain'}] as unknown as Proposal[];
  const merged=mergeProposals([],odd,counter());
  expect(merged.map(c=>[c.id,c.confidence,c.state])).toEqual([['c1','low','proposed'],['c2','low','proposed']]);
 });
 it('until confirmed: an aiGuess check, not planned, not in the tier plan or payload',()=>{
  const changes=mergeProposals(fromLayers(layers),readAnalysis(answer).proposals,counter());
  expect(keys(review(changes,EMPTY_ROOM,{},[])).filter(k=>k.includes(':c1'))).toEqual(['check:aiGuess:c1']);
  expect(ids(planned(changes))).toEqual(['v1']);
  expect(tierPlan('premium',changes).map(l=>l.changeId)).toEqual(['v1']);
  expect(guidePayload(changes,EMPTY_ROOM,{},'premium',{}).changes.map(c=>c.id)).toEqual(['v1']);
 });
 it('a guide task for the unconfirmed guess is dropped; after the customer confirms, it stays',()=>{
  const before=mergeProposals(fromLayers(layers),readAnalysis(answer).proposals,counter());
  const tasks=[aiTask('tiles',{changeIds:['c1'],materials:[{name:'Tile adhesive',purpose:'Wall tiles'}]}),aiTask('paint',{changeIds:['v1'],materials:[{name:'Emulsion',purpose:'Walls'}]})];
  const g1=shownGuide(tasks,before);
  expect(ids(g1.tasks)).toEqual(['paint']);
  expect(materialsShown(g1)).toEqual(['Emulsion']);
  const after=editChange(before,'c1',{state:'confirmed'});
  expect(keys(review(after,EMPTY_ROOM,{},[])).some(k=>k.startsWith('check:aiGuess:c1'))).toBe(false);
  const g2=shownGuide(tasks,after);
  expect(ids(g2.tasks)).toEqual(['tiles','paint']); // wall tiles (rank 2) before paint (rank 4)
  expect(g2.tasks[0]!.help).toBe('pro-recommended');
  expectConnected(g2,after);
 });
 it('if the customer says no, the same guess is not proposed again',()=>{
  const a=readAnalysis(answer).proposals;
  const removed=editChange(mergeProposals(fromLayers(layers),a,counter()),'c1',{state:'removed'});
  const again=mergeProposals(removed,a,counter('d'));
  expect(again.filter(c=>c.kind==='wall-tiles').map(c=>[c.id,c.state])).toEqual([['c1','removed']]);
  expect(ids(planned(again))).toEqual(['v1']);
 });
});

// =====================================================================================================================
describe('Scenario 11: design requires professional work',()=>{
 // Ceiling layer (gypsum) → ceiling; customer adds wiring (2 sockets); wall tiles from the Visualizer.
 const base=()=>{
  const fromViz=fromLayers([layer({target:'ceiling',material:'m_gypsum_plain',label:'False ceiling'}),layer({target:'wall',material:'m_tile_ceramic',label:'Wall tiles'})]);
  return addChange(fromViz,'electrical',counter(),'Add 2 sockets');
 };
 // Room 14 ft × 10 ft = 4267 × 3048 = 13 005 816 mm² = 139.99 sq ft → 140.
 const room:Room={length:len(4267),width:len(3048),height:null};

 it('kinds and the customer-added electrical change (confirmed, certain)',()=>{
  expect(base().map(c=>[c.id,c.kind,c.source,c.state])).toEqual([['v1','ceiling','visualizer','confirmed'],['v2','wall-tiles','visualizer','confirmed'],['c1','electrical','customer','confirmed']]);
 });
 it('review flags ceiling and electrical as professional work',()=>{
  const ws=review(base(),room,{},[]);
  expect(ws.filter(w=>w.level==='pro').map(w=>[w.key,w.changeId])).toEqual([['ceiling','v1'],['electrical','c1']]);
 });
 it('fake AI guide: the electrical task becomes the electrician card with no steps or materials; diy tiles and ceiling are raised',()=>{
  const changes=base();
  const g=shownGuide([
   aiTask('tiles',{changeIds:['v2'],help:'diy',materials:[{name:'Tile adhesive',purpose:'Fix tiles'}],steps:['Spread adhesive']}),
   aiTask('ceil',{changeIds:['v1'],phase:'B',help:'pro-recommended',materials:[{name:'Gypsum board',purpose:'Ceiling'}],dependsOn:['wire']}),
   aiTask('wire',{changeIds:['c1'],phase:'B',help:'diy',materials:[{name:'Copper wire',purpose:'Supply'}],tools:['Tester'],prep:['Switch off the mains'],steps:['Open the board','Connect the wires']}),
   aiTask('m',{general:'measure',phase:'A'}),
  ],changes);
  expect(ids(g.tasks)).toEqual(['m','wire','ceil','tiles']);
  const wire=g.tasks.find(t=>t.id==='wire')!;
  expect([wire.electrician,wire.help,wire.steps,wire.materials,wire.tools,wire.prep]).toEqual([true,'pro-required',[],[],[],[]]);
  expect(g.tasks.find(t=>t.id==='ceil')!.help).toBe('pro-required');
  expect(g.tasks.find(t=>t.id==='tiles')!.help).toBe('pro-recommended');
  expect(materialsShown(g)).toEqual(['Gypsum board','Tile adhesive']);
  expectConnected(g,changes);expectSensibleOrder(g);
 });
 it('enforce is idempotent on the professional guide',()=>{
  const changes=base();
  const g=shownGuide([aiTask('wire',{changeIds:['c1'],phase:'B',steps:['Connect']}),aiTask('tiles',{changeIds:['v2']})],changes);
  expect(enforce(g,changes)).toEqual(g);
 });
 it('electrical is always done now, even on budget and even if marked cosmetic; ceiling (optional) can wait on budget',()=>{
  const changes=editChange(base(),'c1',{priority:'cosmetic'});
  expect(tierPlan('budget',changes).map(l=>[l.changeId,l.now,l.alternative?.id??null])).toEqual([['v1',false,'ceiling-paint'],['v2',true,'ceramic-wall'],['c1',true,null]]);
 });
 it('payload: ceiling area 140 sq ft, electrical has no area and no material level',()=>{
  expect(guidePayload(base(),room,{},'balanced',{}).changes.map(c=>[c.id,c.areaSqFt,c.level])).toEqual([['v1',140,'gypsum-ceiling'],['v2',null,'vitrified-wall'],['c1',null,'']]);
 });
});

// =====================================================================================================================
describe('Scenario 12: design contains an impractical element',()=>{
 const layers=[layer({target:'furniture',material:'m_wood_oak',label:'Large wardrobe'}),layer({target:'wall',kind:'paint',material:'m_paint_blue',colour:'#3366cc'})];
 // Furniture 7 ft wide × 2 ft deep (2134 × 610) for a space 6 ft wide × 2 ft 6 in deep (1829 × 762): too wide.
 // Wall: 3 ft wide (914) × 8 ft high (2438) = 2 228 332 mm²; door 900×2100 + window 1000×1000 = 2 890 000 mm² > wall → 0.
 const room:Room={length:null,width:null,height:len(2438)};
 const sizes={v1:size({width:len(2134),height:len(610),spaceWidth:len(1829),spaceDepth:len(762)}),
  v2:size({width:len(914),openings:[{width:900,height:2100},{width:1000,height:1000}]})};
 const notesBody={notes:[{kind:'fit',text:'  The wardrobe may block the balcony door  '},{kind:'nonsense',text:'x'},{kind:'door',text:'   '}]};

 it('hand lengths',()=>{
  expect([ftIn(7),ftIn(2),ftIn(6),ftIn(2,6),ftIn(3),ftIn(8)]).toEqual([2134,610,1829,762,914,2438]);
 });
 it('furniture fit: too wide, too deep, too big, fits at exactly the space size, unknown while unmeasured',()=>{
  expect(fits(sizes.v1)).toBe('too-wide');
  expect(fits({...sizes.v1,height:len(800)})).toBe('too-big');
  expect(fits({...sizes.v1,width:len(1829),height:len(800)})).toBe('too-deep');
  expect(fits({...sizes.v1,width:len(1829),height:len(762)})).toBe('fits');
  expect(fits({...sizes.v1,spaceDepth:null})).toBe('unknown');
 });
 it('only real AI notes are kept (known topic, non-empty, trimmed)',()=>{
  expect(readAnalysis(notesBody).notes).toEqual([{kind:'fit',text:'The wardrobe may block the balcony door'}]);
 });
 it('review: proven conflicts first (furniture too wide, openings bigger than the wall), then the AI note as "needs checking"',()=>{
  const ws=review(fromLayers(layers),room,sizes,readAnalysis(notesBody).notes);
  expect(ws.filter(w=>w.level==='conflict').map(w=>[w.key,w.changeId,w.detail])).toEqual([['furnitureFit','v1','too-wide'],['openingsTooBig','v2','']]);
  expect(ws.slice(0,2).every(w=>w.level==='conflict')).toBe(true);
  const note=ws.find(w=>w.key==='aiNote')!;
  expect([note.level,note.changeId,note.detail]).toEqual(['check',null,'fit:The wardrobe may block the balcony door']);
 });
 it('the wall area is 0, not negative; the payload says 0 sq ft',()=>{
  const changes=fromLayers(layers);
  expect(areaOf(changes[1]!,room,sizes.v2)).toEqual({kind:'area',mm2:0,source:'customer'});
  expect(guidePayload(changes,room,sizes,'balanced',{}).changes.map(c=>[c.id,c.areaSqFt])).toEqual([['v1',null],['v2',0]]);
 });
 it('after the customer corrects the sizes (smaller piece, one opening), the conflicts go away',()=>{
  const fixed={v1:{...sizes.v1,width:len(1524)},v2:{...sizes.v2,openings:[{width:900,height:2100}]}}; // 5 ft = 1524 mm
  const ws=review(fromLayers(layers),room,fixed,[]);
  expect(ws.filter(w=>w.level==='conflict')).toEqual([]);
  // 2 228 332 − 1 890 000 = 338 332 mm²
  expect(areaOf(fromLayers(layers)[1]!,room,fixed.v2)).toEqual({kind:'area',mm2:338_332,source:'customer'});
 });
 it('unmeasured furniture is a "check" (unknown), never a claimed conflict',()=>{
  expect(keys(review(fromLayers(layers),room,{},[])).filter(k=>k.includes(':v1'))).toEqual(['check:furnitureUnknown:v1']);
 });
});

// =====================================================================================================================
describe('Spec checklist across the scenarios',()=>{
 it('no quantity or price field in the guide, plan record or payload types',()=>{
  type Bad=`${string}quant${string}`|`${string}qty${string}`|`${string}price${string}`|`${string}amount${string}`;
  expectTypeOf<keyof GuideMaterial>().toEqualTypeOf<'name'|'purpose'>();
  expectTypeOf<Extract<Lowercase<keyof GuideTask&string>,Bad>>().toEqualTypeOf<never>();
  expectTypeOf<Extract<Lowercase<keyof Guide&string>,Bad>>().toEqualTypeOf<never>();
  expectTypeOf<Extract<Lowercase<keyof PlanRecord&string>,Bad>>().toEqualTypeOf<never>();
  expectTypeOf<Extract<Lowercase<keyof PlanChange&string>,Bad>>().toEqualTypeOf<never>();
  expectTypeOf<Extract<Lowercase<keyof ReturnType<typeof guidePayload>['changes'][number]&string>,Bad>>().toEqualTypeOf<never>();
 });
 it('no quantity or price key at runtime in a full plan record with a guide, or in the payload',()=>{
  const changes=fromLayers([layer({target:'wall',kind:'paint',material:'m_paint_blue',colour:'#3366cc'}),layer({target:'floor',material:'m_tile_vitrified'})]);
  const room:Room={length:len(3658),width:len(3048),height:len(2743)};
  const g=shownGuide([aiTask('t1',{changeIds:['v1'],materials:[{name:'Emulsion',purpose:'Walls'}]})],changes);
  const rec:PlanRecord={...emptyPlan('o1',changes,1),room,sizes:{v1:size({width:len(13411)})},guide:g};
  expect(isPlanRecord(rec)).toBe(true);
  const allKeys=(v:unknown):string[]=>Array.isArray(v)?v.flatMap(allKeys):v&&typeof v==='object'&&!(v instanceof Uint8Array)?Object.entries(v).flatMap(([k,x])=>[k,...allKeys(x)]):[];
  const bad=/quant|qty|price|amount|rupee|litre|liter|count/i;
  expect(allKeys(rec).filter(k=>bad.test(k))).toEqual([]);
  expect(allKeys(guidePayload(changes,room,rec.sizes,'balanced',{})).filter(k=>bad.test(k))).toEqual([]);
 });
 it('a general task survives without change links; a non-general task with no confirmed link does not',()=>{
  const changes=fromLayers([layer({target:'wall',kind:'paint',material:'m_paint_blue',colour:'#3366cc'})]);
  const g=shownGuide([aiTask('clean',{general:'clean',phase:'D',changeIds:['zz']}),aiTask('orphan',{changeIds:[]}),aiTask('p',{changeIds:['v1']})],changes);
  expect(g.tasks.map(t=>[t.id,t.changeIds])).toEqual([['p',['v1']],['clean',[]]]);
 });
 it('a guide answer that does not fit the format is refused whole (nothing half-used)',()=>{
  expect(readGuide({tasks:[aiTask('t1',{phase:'Z'})]},'en',1)).toBeNull();
  expect(readGuide({tasks:[aiTask('t1',{help:'none'})]},'en',1)).toBeNull();
  expect(readGuide({tasks:'nope'},'hi',1)).toEqual({tasks:[],language:'hi',createdAt:1});
 });
});
