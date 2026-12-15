import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import type {ChangeState,PlanChange} from './changes';
import {enforce,GENERAL_TASKS,isGuide,LIMITS,order} from './guide';
import type {GeneralTask,Guide,GuideTask} from './guide';
import {CHANGE_KINDS,HELPS,PHASES,RULES} from './model';
import type {ChangeKind,Help,Phase} from './model';

// D109 builder tests (Claude-authored): the app's own safety pass and ordering of the AI-written guide.
const change=(id:string,kind:ChangeKind,state:ChangeState='confirmed'):PlanChange=>({
 id,kind,target:'wall',existing:'',desired:'',source:'customer',confidence:'certain',state,priority:'essential',material:null,colour:null});
const task=(id:string,over:Partial<GuideTask>={}):GuideTask=>({id,changeIds:[],general:null,phase:'C',title:id,why:'',where:'',materials:[],tools:[],prep:[],steps:[],
 help:'diy',helpWhy:'',dependsOn:[],output:'',checklist:[],cautions:[],electrician:false,...over});
const guide=(tasks:GuideTask[]):Guide=>({tasks,language:'en',createdAt:1});
const ids=(ts:readonly {id:string}[])=>ts.map(t=>t.id);
const rank=(h:Help)=>HELPS.indexOf(h);

describe('D109 guide order',()=>{
 it('runs phase A to D',()=>{
  const ts=[task('fin',{phase:'D'}),task('surf',{phase:'C'}),task('site',{phase:'B'}),task('plan',{phase:'A'})];
  expect(ids(order(ts,[]))).toEqual(['plan','site','surf','fin']);
 });
 it('inside a phase: wet and heavy work first, general tasks by their fixed place',()=>{
  const changes=[change('p','paint'),change('t','wall-tiles'),change('f','floor-tiles')];
  const ts=[task('paint',{changeIds:['p']}),task('floor',{changeIds:['f']}),task('tiles',{changeIds:['t']})];
  expect(ids(order(ts,changes))).toEqual(['tiles','floor','paint']);
  const gen=[task('x',{phase:'A'}),task('protect',{phase:'A',general:'protect'}),task('measure',{phase:'A',general:'measure'}),task('finalise',{phase:'A',general:'finalise'})];
  expect(ids(order(gen,[]))).toEqual(['measure','finalise','protect','x']);
  const end=[task('inspect',{phase:'D',general:'inspect'}),task('clean',{phase:'D',general:'clean'}),task('sofa',{phase:'D',changeIds:['s']})];
  expect(ids(order(end,[change('s','furniture')]))).toEqual(['sofa','clean','inspect']);
 });
 it('a dependency inside the phase wins over the rank',()=>{
  const changes=[change('p','paint'),change('t','wall-tiles')];
  const ts=[task('tiles',{changeIds:['t'],dependsOn:['paint']}),task('paint',{changeIds:['p']})];
  expect(ids(order(ts,changes))).toEqual(['paint','tiles']);
 });
 it('ignores dependencies on unknown tasks, on itself and on a later phase',()=>{
  const ts=[task('b',{phase:'B',dependsOn:['ghost','b']}),task('a',{phase:'A',dependsOn:['c']}),task('c',{phase:'C'})];
  expect(ids(order(ts,[]))).toEqual(['a','b','c']);
 });
 it('breaks a cycle by taking the earliest remaining task',()=>{
  const ts=[task('x',{dependsOn:['y']}),task('y',{dependsOn:['x']})];
  expect(ids(order(ts,[]))).toEqual(['x','y']);
 });
 it('keeps phase order even when an earlier phase has a dependency cycle',()=>{
  // Planning tasks that (wrongly) depend on each other must still come before finishing work.
  const ts=[task('a1',{phase:'A',dependsOn:['a2']}),task('a2',{phase:'A',dependsOn:['a1']}),task('d',{phase:'D'})];
  expect(ids(order(ts,[]))).toEqual(['a1','a2','d']);
 });
 it('returns a permutation that respects phase order and in-phase dependencies when acyclic (property)',()=>{
  const arb=fc.integer({min:1,max:12}).chain(n=>fc.tuple(
   fc.array(fc.record({phase:fc.constantFrom<Phase>(...PHASES),deps:fc.uniqueArray(fc.nat({max:n-1}),{maxLength:3}),kind:fc.option(fc.constantFrom(...CHANGE_KINDS)),
    general:fc.option(fc.constantFrom<GeneralTask>(...GENERAL_TASKS))}),{minLength:n,maxLength:n}),
   fc.array(fc.double({min:0,max:1,noNaN:true}),{minLength:n,maxLength:n})));
  fc.assert(fc.property(arb,([specs,shuffle])=>{
   // Task i may only depend on tasks with a smaller i, so the dependency graph is acyclic; then shuffle the input.
   const changes=specs.flatMap((s,i)=>s.kind?[change(`c${i}`,s.kind)]:[]);
   const built=specs.map((s,i)=>task(`t${i}`,{phase:s.phase,general:s.general,changeIds:s.kind?[`c${i}`]:[],dependsOn:s.deps.filter(j=>j<i).map(j=>`t${j}`)}));
   const input=built.map((t,i)=>({t,k:shuffle[i]!})).sort((a,b)=>a.k-b.k).map(x=>x.t);
   const out=order(input,changes);
   const pos=new Map(out.map((t,i)=>[t.id,i]));
   if(out.length!==input.length||new Set(out).size!==out.length||!input.every(t=>out.includes(t)))return false;
   if(!out.every((t,i)=>i===0||PHASES.indexOf(out[i-1]!.phase)<=PHASES.indexOf(t.phase)))return false;
   const phaseOf=new Map(built.map(t=>[t.id,PHASES.indexOf(t.phase)]));
   return built.every(t=>t.dependsOn.every(d=>phaseOf.get(d)!>PHASES.indexOf(t.phase)||pos.get(d)!<pos.get(t.id)!));
  }));
 });
 it('always returns a permutation, even with cycles and repeated links (property)',()=>{
  const arb=fc.array(fc.record({phase:fc.constantFrom<Phase>(...PHASES),deps:fc.array(fc.nat({max:9}),{maxLength:4})}),{maxLength:10});
  fc.assert(fc.property(arb,specs=>{
   const ts=specs.map((s,i)=>task(`t${i}`,{phase:s.phase,dependsOn:s.deps.map(j=>`t${j}`)}));
   const out=order(ts,[]);
   return out.length===ts.length&&ts.every(t=>out.includes(t));
  }));
 });
});

describe('D109 guide safety pass',()=>{
 const changes=[change('p','paint'),change('e','electrical'),change('t','wall-tiles','proposed'),change('r','floor-tiles','retained'),change('ce','ceiling'),change('x','decor','removed')];
 const steps={materials:[{name:'Wire',purpose:'Supply'}],tools:['Tester'],prep:['Switch off mains'],steps:['Open the board']};
 const g=guide([
  task('T1',{changeIds:['p']}),
  task('T2',{changeIds:['p','t'],help:'diy'}),
  task('T3',{changeIds:['t']}),
  task('T4',{changeIds:['r']}),
  task('T5',{changeIds:['e'],phase:'B',...steps}),
  task('T6',{changeIds:['ce'],phase:'B'}),
  task('T7',{changeIds:['t'],general:'inspect',phase:'D'}),
  task('T8',{changeIds:['ghost']}),
  task('T9',{changeIds:['p','e'],...steps}),
  task('T10',{changeIds:['p'],help:'pro-required'}),
  task('T11',{changeIds:['x']}),
 ]);
 const out=enforce(g,changes);
 const byId=new Map(out.tasks.map(t=>[t.id,t]));
 it('drops tasks that belong to no confirmed change (AI guesses, kept or removed changes, unknown ids)',()=>{
  expect(ids(out.tasks).sort()).toEqual(['T1','T10','T2','T5','T6','T7','T9']);
 });
 it('drops links to changes that are not confirmed, but keeps general tasks',()=>{
  expect(byId.get('T2')!.changeIds).toEqual(['p']);
  expect(byId.get('T7')!.changeIds).toEqual([]);
  expect(byId.get('T7')!.general).toBe('inspect');
 });
 it('electrical work becomes the fixed "call a licensed electrician" card with no steps or materials',()=>{
  for(const id of ['T5','T9']){
   const t=byId.get(id)!;
   expect(t.electrician,id).toBe(true);
   expect(t.help,id).toBe('pro-required');
   expect([t.materials,t.tools,t.prep,t.steps],id).toEqual([[],[],[],[]]);
  }
 });
 it('ceiling work is raised to professional-required; help is never lowered',()=>{
  expect(byId.get('T6')!.help).toBe('pro-required');
  expect(byId.get('T1')!.help).toBe('diy');
  expect(byId.get('T10')!.help).toBe('pro-required');
 });
 it('orders the result phase by phase',()=>{
  expect(out.tasks.map(t=>t.phase)).toEqual(['B','B','C','C','C','C','D']);
  expect(out.language).toBe('en');
  expect(out.createdAt).toBe(1);
 });
 it('is idempotent, never below the rule table, never linked to unconfirmed work (property)',()=>{
  const state=fc.constantFrom<ChangeState>('proposed','confirmed','retained','removed');
  const arb=fc.tuple(
   fc.array(fc.record({kind:fc.constantFrom(...CHANGE_KINDS),state}),{minLength:1,maxLength:8}),
   fc.array(fc.record({links:fc.uniqueArray(fc.nat({max:9}),{maxLength:3}),help:fc.constantFrom<Help>(...HELPS),phase:fc.constantFrom<Phase>(...PHASES),
    general:fc.option(fc.constantFrom<GeneralTask>(...GENERAL_TASKS)),electrician:fc.boolean(),deps:fc.array(fc.nat({max:9}),{maxLength:3}),withSteps:fc.boolean()}),{maxLength:10}));
  fc.assert(fc.property(arb,([cs,specs])=>{
   const changes=cs.map((c,i)=>change(`c${i}`,c.kind,c.state));
   const g0=guide(specs.map((s,i)=>task(`t${i}`,{changeIds:s.links.map(j=>`c${j}`),help:s.help,phase:s.phase,general:s.general,electrician:s.electrician,
    dependsOn:s.deps.map(j=>`t${j}`),...(s.withSteps?steps:{})})));
   const once=enforce(g0,changes),twice=enforce(once,changes);
   expect(twice).toEqual(once);
   const kindOf=new Map(changes.filter(c=>c.state==='confirmed').map(c=>[c.id,c.kind]));
   for(const t of once.tasks){
    const orig=g0.tasks.find(x=>x.id===t.id)!;
    expect(t.changeIds.every(id=>kindOf.has(id))).toBe(true);
    expect(t.changeIds.length>0||t.general!==null).toBe(true);
    expect(rank(t.help)).toBeGreaterThanOrEqual(rank(orig.help));
    for(const id of t.changeIds)expect(rank(t.help)).toBeGreaterThanOrEqual(rank(RULES[kindOf.get(id)!].help));
    if(t.changeIds.some(id=>kindOf.get(id)==='electrical')||orig.electrician){
     expect(t.electrician).toBe(true);
     expect(t.help).toBe('pro-required');
     expect([t.materials,t.tools,t.prep,t.steps]).toEqual([[],[],[],[]]);
    }
   }
   // Every input task that links to a confirmed change, or is general, survives.
   const kept=g0.tasks.filter(t=>t.general!==null||t.changeIds.some(id=>kindOf.has(id))).map(t=>t.id).sort();
   expect(ids(once.tasks).sort()).toEqual(kept);
  }),{numRuns:200});
 });
});

describe('D109 stored guide',()=>{
 const ok=guide([task('a',{changeIds:['p'],steps:['Sand','Prime','Paint'],materials:[{name:'Primer',purpose:'Seal'}]}),task('m',{general:'measure',phase:'A'})]);
 it('accepts a guide as the server returns it',()=>{
  expect(isGuide(ok)).toBe(true);
  expect(isGuide({...ok,language:'hi'})).toBe(true);
  expect(isGuide(enforce(ok,[change('p','paint')]))).toBe(true);
 });
 it('refuses damaged or oversized guides',()=>{
  const t0=ok.tasks[0]!;
  const bad:unknown[]=[null,[],{...ok,language:'fr'},{...ok,createdAt:'now'},{...ok,tasks:'x'},
   guide(Array.from({length:LIMITS.tasks+1},(_,i)=>task(`t${i}`))),
   guide([{...t0,help:'expert' as Help}]),guide([{...t0,phase:'E' as Phase}]),guide([{...t0,general:'dance' as GeneralTask}]),
   guide([{...t0,steps:Array.from({length:21},()=>'s')}]),guide([{...t0,tools:Array.from({length:13},()=>'s')}]),
   guide([{...t0,title:'x'.repeat(121)}]),guide([{...t0,why:'x'.repeat(401)}]),guide([{...t0,id:'x'.repeat(41)}]),
   guide([{...t0,materials:[{name:'Primer'}] as unknown as GuideTask['materials']}]),guide([{...t0,changeIds:[5] as unknown as string[]}]),
   guide([{...t0,electrician:'no' as unknown as boolean}]),guide([null as unknown as GuideTask])];
  for(const v of bad)expect(isGuide(v),JSON.stringify(v)?.slice(0,80)).toBe(false);
 });
});
