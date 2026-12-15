import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import type {Target} from '../layers';
import type {ChangeState,PlanChange} from './changes';
import {review} from './feasibility';
import type {AiNote,Warning} from './feasibility';
import {EMPTY_ROOM,EMPTY_SIZE} from './measure';
import type {ChangeSize,Length,Room} from './measure';
import {CHANGE_KINDS} from './model';
import type {ChangeKind} from './model';

// D109 builder tests (Claude-authored): the rule-based practicality review. Expected warnings are listed by hand.
const change=(id:string,kind:ChangeKind,state:ChangeState='confirmed',target:Target='wall'):PlanChange=>({
 id,kind,target,existing:'',desired:'',source:'customer',confidence:'certain',state,priority:'essential',material:null,colour:null});
const cust=(mm:number):Length=>({mm,source:'customer'});
const brief=(ws:readonly Warning[])=>ws.map(w=>[w.level,w.key,w.changeId,w.detail]);

describe('D109 practicality review',()=>{
 it('lists conflicts first, then professional work, then things to check',()=>{
  const changes=[change('p','paint'),change('e','electrical'),change('ce','ceiling','confirmed','ceiling'),change('f','furniture','confirmed','furniture'),
   change('w','wall-tiles','proposed'),change('r','floor-tiles','retained','floor'),change('x','electrical','removed')];
  const sizes:Record<string,ChangeSize>={f:{...EMPTY_SIZE,width:cust(2000),height:cust(600),spaceWidth:cust(1900),spaceDepth:cust(700)}};
  const notes:AiNote[]=[{kind:'door',text:'Door may hit the new wardrobe'}];
  expect(brief(review(changes,EMPTY_ROOM,sizes,notes))).toEqual([
   ['conflict','furnitureFit','f','too-wide'],
   ['pro','electrical','e',''],
   ['pro','ceiling','ce',''],
   ['check','measure','p','width,room-height'],
   ['check','wallSurface','p',''],
   ['check','measure','ce','room-length,room-width'],
   ['check','aiGuess','w',''],
   ['check','aiNote',null,'door:Door may hit the new wardrobe'],
  ]);
 });
 it('electrical and ceiling work is always flagged for a professional',()=>{
  const ws=review([change('e','electrical'),change('c','ceiling','confirmed','ceiling')],{length:cust(3000),width:cust(3000),height:cust(2700)},{},[]);
  expect(brief(ws)).toEqual([['pro','electrical','e',''],['pro','ceiling','c','']]);
 });
 it('an AI guess is only "needs checking", never planned work, until confirmed',()=>{
  const ws=review([change('e','electrical','proposed')],EMPTY_ROOM,{},[]);
  expect(brief(ws)).toEqual([['check','aiGuess','e','']]);
  expect(review([change('k','paint','retained')],EMPTY_ROOM,{},[])).toEqual([]);
 });
 it('flags floors, carpentry and furniture that cannot be checked yet',()=>{
  const room:Room={length:cust(3000),width:cust(4000),height:cust(2700)};
  const ws=review([change('t','floor-tiles','confirmed','floor'),change('m','marble-look','confirmed','floor'),change('wo','wood-flooring','confirmed','floor'),
   change('wr','wardrobe-finish','confirmed','wardrobe'),change('fu','furniture','confirmed','furniture')],room,{wr:{...EMPTY_SIZE,width:cust(1500),height:cust(2100)}},[]);
  expect(brief(ws)).toEqual([['check','floorLevel','t',''],['check','floorLevel','m',''],['check','floorLevel','wo',''],['check','carpentry','wr',''],['check','furnitureUnknown','fu','']]);
 });
 it('proves a conflict when doors and windows cover the whole wall',()=>{
  const room:Room={length:null,width:null,height:cust(2700)};
  const ws=review([change('p','paint')],room,{p:{...EMPTY_SIZE,width:cust(1000),openings:[{width:2000,height:2000}]}},[]);
  expect(brief(ws)).toEqual([['conflict','openingsTooBig','p',''],['check','wallSurface','p','']]);
  // A wall with space left is not a conflict.
  const ok=review([change('p','paint')],room,{p:{...EMPTY_SIZE,width:cust(3000),openings:[{width:900,height:2100}]}},[]);
  expect(brief(ok)).toEqual([['check','wallSurface','p','']]);
 });
 it('furniture that fits raises nothing; too deep or too big is a conflict',()=>{
  const space={spaceWidth:cust(1900),spaceDepth:cust(700)};
  const at=(w:number,d:number)=>brief(review([change('f','furniture','confirmed','furniture')],EMPTY_ROOM,{f:{...EMPTY_SIZE,width:cust(w),height:cust(d),...space}},[]));
  expect(at(1800,600)).toEqual([]);
  expect(at(1800,800)).toEqual([['conflict','furnitureFit','f','too-deep']]);
  expect(at(2000,800)).toEqual([['conflict','furnitureFit','f','too-big']]);
 });
 it('warnings are sorted by level, have unique ids, and never mention changes that are kept or removed (property)',()=>{
  const state=fc.constantFrom<ChangeState>('proposed','confirmed','retained','removed');
  const arb=fc.array(fc.record({kind:fc.constantFrom(...CHANGE_KINDS),state}),{maxLength:20}).map(xs=>xs.map((x,i)=>change(`c${i}`,x.kind,x.state)));
  const notes=fc.array(fc.record({kind:fc.constantFrom<AiNote['kind']>('fit','door','ceiling','pattern','carpentry','surface','other'),text:fc.string({maxLength:20})}),{maxLength:5});
  const lvl={conflict:0,pro:1,check:2} as const;
  fc.assert(fc.property(arb,notes,(changes,ns)=>{
   const ws=review(changes,EMPTY_ROOM,{},ns);
   const live=new Set(changes.filter(c=>c.state==='confirmed'||c.state==='proposed').map(c=>c.id));
   const sorted=ws.every((w,i)=>i===0||lvl[ws[i-1]!.level]<=lvl[w.level]);
   const pros=changes.filter(c=>c.state==='confirmed'&&(c.kind==='electrical'||c.kind==='ceiling')).every(c=>ws.some(w=>w.changeId===c.id&&w.level==='pro'));
   return sorted&&pros&&new Set(ws.map(w=>w.id)).size===ws.length&&ws.every(w=>w.changeId===null||live.has(w.changeId))
    &&ws.filter(w=>w.key==='aiNote').length===ns.length&&ws.filter(w=>w.key==='aiGuess').length===changes.filter(c=>c.state==='proposed').length;
  }));
 });
});
