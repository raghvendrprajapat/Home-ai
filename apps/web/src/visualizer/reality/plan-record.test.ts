import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import {TARGETS} from '../layers';
import type {ChangeState,Confidence,PlanChange} from './changes';
import type {GuideTask} from './guide';
import {EMPTY_ROOM,EMPTY_SIZE} from './measure';
import {CHANGE_KINDS,PRIORITIES} from './model';
import {emptyPlan,isPlanChange,isPlanRecord,MAX_NOTES,PLAN_VERSION} from './plan-record';
import type {PlanRecord} from './plan-record';

// D109 builder tests (Claude-authored): the plan kept with a room photo session; a damaged record is refused whole.
const change=(id:string,over:Partial<PlanChange>={}):PlanChange=>({
 id,kind:'paint',target:'wall',existing:'Cream',desired:'Sky blue',source:'visualizer',confidence:'certain',state:'confirmed',priority:'essential',material:'m_paint_blue',colour:'#bcd7ea',...over});
const task:GuideTask={id:'t1',changeIds:['a'],general:null,phase:'C',title:'Paint the walls',why:'New colour',where:'North wall',materials:[{name:'Primer',purpose:'Seal'}],
 tools:['Roller'],prep:['Fill cracks'],steps:['Prime','Paint twice'],help:'diy',helpWhy:'Simple',dependsOn:[],output:'Even colour',checklist:['No patches'],cautions:['Ventilate'],electrician:false};
const full:PlanRecord={
 v:1,optionId:'o1',changes:[change('a'),change('b',{kind:'ceiling',target:'ceiling',source:'ai',confidence:'medium',state:'proposed',material:null,colour:null,priority:'optional'})],
 unit:'m',room:{length:{mm:3658,source:'customer'},width:{mm:3048,source:'professional'},height:null},
 sizes:{a:{...EMPTY_SIZE,width:{mm:3000,source:'customer'},openings:[{width:900,height:2100}]}},tier:'premium',choices:{a:'premium-emulsion'},
 inspiration:{jpeg:Uint8Array.of(1,2,3),reading:{colours:['#ffffff','#112233'],materials:['Marble'],style:'Modern'}},
 notes:[{kind:'door',text:'Door may hit the wardrobe'}],guide:{tasks:[task],language:'hi',createdAt:5},ticks:{'t:t1':true,'m:measure':false},updatedAt:10,
};

describe('D109 plan record',()=>{
 it('a new plan starts in feet, balanced tier, with nothing measured',()=>{
  const p=emptyPlan(null,[change('a')],123);
  expect(p).toEqual({v:1,optionId:null,changes:[change('a')],unit:'ft',room:{length:null,width:null,height:null},sizes:{},tier:'balanced',choices:{},
   inspiration:null,notes:[],guide:null,ticks:{},updatedAt:123});
  expect(PLAN_VERSION).toBe(1);
  expect(isPlanRecord(p)).toBe(true);
  expect(isPlanRecord(emptyPlan('o1',[],0))).toBe(true);
 });
 it('accepts a full plan and its structured clone (what IndexedDB returns)',()=>{
  expect(isPlanRecord(full)).toBe(true);
  expect(isPlanRecord(structuredClone(full))).toBe(true);
  expect(isPlanRecord({...full,inspiration:{jpeg:Uint8Array.of(9),reading:null}})).toBe(true);
  expect(isPlanRecord({...full,changes:Array.from({length:20},(_,i)=>change(`c${i}`))})).toBe(true);
  expect(isPlanRecord({...full,notes:Array.from({length:MAX_NOTES},()=>({kind:'other',text:'x'}))})).toBe(true);
 });
 it('refuses damaged records',()=>{
  const bad:[string,unknown][]=[
   ['null',null],['array',[full]],['bytes',Uint8Array.of(1)],
   ['version',{...full,v:2}],['unit',{...full,unit:'cm'}],['tier',{...full,tier:'luxury'}],['optionId',{...full,optionId:'x'.repeat(41)}],
   ['changes not a list',{...full,changes:{}}],['21 changes',{...full,changes:Array.from({length:21},(_,i)=>change(`c${i}`))}],
   ['duplicate ids',{...full,changes:[change('a'),change('a',{kind:'decor'})]}],
   ['change kind',{...full,changes:[change('a',{kind:'roofing' as PlanChange['kind']})]}],
   ['change target',{...full,changes:[change('a',{target:'roof' as PlanChange['target']})]}],
   ['change state',{...full,changes:[change('a',{state:'done' as ChangeState})]}],
   ['change confidence',{...full,changes:[change('a',{confidence:'sure' as Confidence})]}],
   ['change source',{...full,changes:[change('a',{source:'web' as PlanChange['source']})]}],
   ['change priority',{...full,changes:[change('a',{priority:'urgent' as PlanChange['priority']})]}],
   ['change colour',{...full,changes:[change('a',{colour:'#BCD7EA'})]}],
   ['change material',{...full,changes:[change('a',{material:'http://x'})]}],
   ['change id empty',{...full,changes:[change('')]}],
   ['change text too long',{...full,changes:[change('a',{desired:'x'.repeat(81)})]}],
   ['room',{...full,room:{length:{mm:0,source:'customer'},width:null,height:null}}],
   ['sizes array',{...full,sizes:[]}],['sizes bad opening',{...full,sizes:{a:{...EMPTY_SIZE,openings:[{width:-1,height:5}]}}}],
   ['choices',{...full,choices:{a:5}}],['choices too long',{...full,choices:{a:'x'.repeat(41)}}],
   ['inspiration empty photo',{...full,inspiration:{jpeg:new Uint8Array(0),reading:null}}],
   ['inspiration not bytes',{...full,inspiration:{jpeg:[1,2],reading:null}}],
   ['inspiration colour',{...full,inspiration:{jpeg:Uint8Array.of(1),reading:{colours:['#FFF'],materials:[],style:''}}}],
   ['inspiration 7 colours',{...full,inspiration:{jpeg:Uint8Array.of(1),reading:{colours:Array.from({length:7},()=>'#ffffff'),materials:[],style:''}}}],
   ['note kind',{...full,notes:[{kind:'price',text:'x'}]}],['note too long',{...full,notes:[{kind:'fit',text:'x'.repeat(301)}]}],
   ['13 notes',{...full,notes:Array.from({length:MAX_NOTES+1},()=>({kind:'other',text:'x'}))}],
   ['guide',{...full,guide:{tasks:[],language:'fr',createdAt:1}}],['guide task',{...full,guide:{tasks:[{...task,help:'none'}],language:'en',createdAt:1}}],
   ['ticks',{...full,ticks:{a:'yes'}}],['ticks array',{...full,ticks:[true]}],
   ['updatedAt NaN',{...full,updatedAt:Number.NaN}],['updatedAt Infinity',{...full,updatedAt:Number.POSITIVE_INFINITY}],['updatedAt string',{...full,updatedAt:'10'}],
  ];
  for(const [name,v] of bad)expect(isPlanRecord(v),name).toBe(false);
 });
 it('accepts emptyPlan(...) of any valid change list and refuses any damaged copy (property)',()=>{
  const changeArb=fc.record({kind:fc.constantFrom(...CHANGE_KINDS),target:fc.constantFrom(...TARGETS),state:fc.constantFrom<ChangeState>('proposed','confirmed','retained','removed'),
   priority:fc.constantFrom(...PRIORITIES),confidence:fc.constantFrom<Confidence>('certain','high','medium','low'),source:fc.constantFrom<PlanChange['source']>('visualizer','ai','customer'),
   existing:fc.string({maxLength:80}),desired:fc.string({maxLength:80}),material:fc.option(fc.constantFrom('m_paint_blue','custom','upload')),colour:fc.option(fc.constantFrom('#000000','#a0b1c2'))});
  const listArb=fc.array(changeArb,{maxLength:20}).map(xs=>xs.map((x,i)=>change(`c${i}`,x)));
  const damages:((p:PlanRecord)=>unknown)[]=[
   p=>({...p,v:0}),p=>({...p,unit:'yd'}),p=>({...p,tier:'gold'}),p=>({...p,room:null}),p=>({...p,sizes:null}),p=>({...p,choices:{x:null}}),
   p=>({...p,notes:null}),p=>({...p,guide:{}}),p=>({...p,ticks:{x:1}}),p=>({...p,updatedAt:undefined}),p=>({...p,changes:[...p.changes,{...change('z'),kind:'gas'}]}),
   p=>({...p,changes:[...p.changes,change('d'),change('d')]}),p=>({...p,optionId:5}),p=>({...p,inspiration:{jpeg:null,reading:null}}),
   p=>Object.fromEntries(Object.entries(p).filter(([k])=>k!=='room')),
  ];
  fc.assert(fc.property(listArb,fc.option(fc.string({maxLength:40})),fc.integer(),fc.nat({max:damages.length-1}),(changes,optionId,now,d)=>{
   const p=emptyPlan(optionId,changes,now);
   return isPlanRecord(p)&&isPlanRecord(structuredClone(p))&&!isPlanRecord(damages[d]!(p));
  }));
 });
 it('isPlanChange accepts what the planner writes',()=>{
  expect(isPlanChange(change('a'))).toBe(true);
  expect(isPlanChange(change('a',{material:null,colour:null,existing:'',desired:''}))).toBe(true);
  expect(isPlanChange(change('x'.repeat(40)))).toBe(true);
  expect(isPlanChange(change('x'.repeat(41)))).toBe(false);
  expect(isPlanChange([change('a')])).toBe(false);
  expect(EMPTY_ROOM).toEqual({length:null,width:null,height:null});
 });
});
