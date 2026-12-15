import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import type {ChangeState,PlanChange} from './changes';
import type {Guide,GuideTask} from './guide';
import type {ChangeKind} from './model';
import {progress,progressItems} from './progress';

// D109 builder tests (Claude-authored): progress items with and without a guide, and the percentage.
const change=(id:string,kind:ChangeKind,state:ChangeState='confirmed'):PlanChange=>({
 id,kind,target:'wall',existing:'',desired:'',source:'customer',confidence:'certain',state,priority:'essential',material:null,colour:null});
const task=(id:string):GuideTask=>({id,changeIds:[],general:'measure',phase:'A',title:id,why:'',where:'',materials:[],tools:[],prep:[],steps:[],
 help:'diy',helpWhy:'',dependsOn:[],output:'',checklist:[],cautions:[],electrician:false});
const changes=[change('a','paint'),change('b','floor-tiles','proposed'),change('c','ceiling'),change('d','decor','retained')];

describe('D109 progress items',()=>{
 it('without a guide: fixed milestones around one item per planned change',()=>{
  expect(progressItems(changes,null)).toEqual([
   {id:'m:measure',milestone:'measure',changeId:null,taskId:null},
   {id:'m:materials',milestone:'materials',changeId:null,taskId:null},
   {id:'m:protect',milestone:'protect',changeId:null,taskId:null},
   {id:'c:a',milestone:null,changeId:'a',taskId:null},
   {id:'c:c',milestone:null,changeId:'c',taskId:null},
   {id:'m:inspect',milestone:'inspect',changeId:null,taskId:null},
  ]);
  expect(progressItems([],null).map(i=>i.id)).toEqual(['m:measure','m:materials','m:protect','m:inspect']);
 });
 it('with a guide: one item per task; an empty guide falls back to milestones',()=>{
  const g:Guide={tasks:[task('t1'),task('t2')],language:'hi',createdAt:5};
  expect(progressItems(changes,g)).toEqual([{id:'t:t1',milestone:null,changeId:null,taskId:'t1'},{id:'t:t2',milestone:null,changeId:null,taskId:'t2'}]);
  expect(progressItems(changes,{...g,tasks:[]}).map(i=>i.id)).toEqual(['m:measure','m:materials','m:protect','c:a','c:c','m:inspect']);
 });
});

describe('D109 progress',()=>{
 const items=progressItems(changes,null);
 it('counts only ticks of items still on the list',()=>{
  expect(progress(items,{})).toEqual({done:0,total:6,percent:0});
  expect(progress(items,{'m:measure':true,'c:a':true,'c:b':true,'c:d':true,'t:x':true})).toEqual({done:2,total:6,percent:33});
  expect(progress(items,{'m:measure':true,'m:materials':true,'m:protect':true,'c:a':false})).toEqual({done:3,total:6,percent:50});
  expect(progress(items,{'m:measure':true,'m:materials':true,'m:protect':true,'c:a':true})).toEqual({done:4,total:6,percent:67});
  expect(progress(items,Object.fromEntries(items.map(i=>[i.id,true])))).toEqual({done:6,total:6,percent:100});
  expect(progress([],{'m:measure':true})).toEqual({done:0,total:0,percent:0});
 });
 it('percent is a whole number from 0 to 100 and done never exceeds total (property)',()=>{
  const state=fc.constantFrom<ChangeState>('proposed','confirmed','retained','removed');
  const arb=fc.array(state,{maxLength:20}).map(ss=>ss.map((s,i)=>change(`k${i}`,'paint',s)));
  fc.assert(fc.property(arb,fc.dictionary(fc.oneof(fc.constantFrom('m:measure','m:inspect','c:k0','c:k1','c:k5'),fc.string({maxLength:5})),fc.boolean()),(cs,ticks)=>{
   const its=progressItems(cs,null);
   const r=progress(its,ticks);
   return Number.isInteger(r.percent)&&r.percent>=0&&r.percent<=100&&r.done>=0&&r.done<=r.total&&r.total===4+cs.filter(c=>c.state==='confirmed').length
    &&(r.total===0?r.percent===0:Math.abs(r.percent-r.done*100/r.total)<=0.5);
  }));
 });
});
