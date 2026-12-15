import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import type {ChangeState,PlanChange} from './changes';
import {CHANGE_KINDS,PRIORITIES} from './model';
import type {ChangeKind,Priority} from './model';
import {ALTERNATIVES,chosenAlternative,isTier,tierPlan,TIERS} from './options';
import type {Tier} from './options';

// D109 builder tests (Claude-authored): budget options of the same design, with relative cost words and no prices.
const change=(id:string,kind:ChangeKind,priority:Priority,state:ChangeState='confirmed'):PlanChange=>({
 id,kind,target:'wall',existing:'',desired:'',source:'customer',confidence:'certain',state,priority,material:null,colour:null});
const list=[change('p','paint','cosmetic'),change('wp','wallpaper','optional'),change('ft','floor-tiles','essential'),change('d','decor','cosmetic'),
 change('e','electrical','optional'),change('ai','ceiling','essential','proposed'),change('k','wall-tiles','essential','retained')];
const view=(tier:Tier)=>tierPlan(tier,list).map(l=>[l.changeId,l.now,l.alternative?.id??null]);

describe('D109 budget options',()=>{
 it('budget does essentials, always paint (even when cosmetic) and always electrical safety work',()=>{
  expect(view('budget')).toEqual([['p',true,'distemper'],['wp',false,'paint-instead'],['ft',true,'ceramic-floor'],['d',false,null],['e',true,null]]);
 });
 it('balanced adds optional work; premium does everything',()=>{
  expect(view('balanced')).toEqual([['p',true,'emulsion'],['wp',true,'wallpaper'],['ft',true,'vitrified-floor'],['d',false,null],['e',true,null]]);
  expect(view('premium')).toEqual([['p',true,'premium-emulsion'],['wp',true,'textured-wallpaper'],['ft',true,'large-vitrified'],['d',true,null],['e',true,null]]);
 });
 it('never plans AI guesses that are not confirmed, or changes kept as they are',()=>{
  for(const t of TIERS)expect(tierPlan(t,list).map(l=>l.changeId)).not.toContain('ai');
  for(const t of TIERS)expect(tierPlan(t,list).map(l=>l.changeId)).not.toContain('k');
 });
 it('has no prices anywhere: alternatives carry only the words lower, medium or higher, cheapest first',()=>{
  for(const [kind,alts] of Object.entries(ALTERNATIVES)){
   expect(alts!.map(a=>a.cost),kind).toEqual(['lower','medium','higher']);
   for(const a of alts!){
    expect(Object.keys(a).sort(),kind).toEqual(['cost','id']);
    expect(a.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
   }
  }
  expect(JSON.stringify(ALTERNATIVES)).not.toMatch(/\d|₹|\$|price|rupee|cost":"(?!lower|medium|higher)/i);
  for(const t of TIERS)for(const line of tierPlan(t,list)){
   expect(Object.keys(line).sort()).toEqual(['alternative','changeId','now']);
   expect(JSON.stringify(line)).not.toMatch(/\d|₹|price|rupee/i);
  }
  // Work that is not a material choice has no alternatives at all.
  for(const k of ['electrical','decor','lighting-decor','other'] as const)expect(ALTERNATIVES[k]).toBeUndefined();
 });
 it('the customer\'s own choice wins when it is a known alternative for that work',()=>{
  expect(chosenAlternative({kind:'marble-look'},'budget','natural-marble')).toEqual({id:'natural-marble',cost:'higher'});
  expect(chosenAlternative({kind:'marble-look'},'budget','bogus')).toEqual({id:'marble-look-tile',cost:'lower'});
  expect(chosenAlternative({kind:'floor-tiles'},'premium','distemper')).toEqual({id:'large-vitrified',cost:'higher'});
  expect(chosenAlternative({kind:'paint'},'balanced',undefined)).toEqual({id:'emulsion',cost:'medium'});
  expect(chosenAlternative({kind:'decor'},'premium','distemper')).toBeNull();
  expect(chosenAlternative({kind:'electrical'},'budget',undefined)).toBeNull();
 });
 it('recognises the three tiers only',()=>{
  expect(TIERS.every(isTier)).toBe(true);
  for(const v of ['cheap','Budget','',null,1])expect(isTier(v)).toBe(false);
 });
 it('tiers are nested, cover every planned change in order, and suggest the tier\'s own cost word (property)',()=>{
  const arb=fc.array(fc.record({kind:fc.constantFrom(...CHANGE_KINDS),priority:fc.constantFrom(...PRIORITIES),state:fc.constantFrom<ChangeState>('proposed','confirmed','retained','removed')}),{maxLength:20})
   .map(xs=>xs.map((x,i)=>change(`c${i}`,x.kind,x.priority,x.state)));
  const word={budget:'lower',balanced:'medium',premium:'higher'} as const;
  fc.assert(fc.property(arb,changes=>{
   const ids=changes.filter(c=>c.state==='confirmed').map(c=>c.id);
   const now=(t:Tier)=>new Set(tierPlan(t,changes).filter(l=>l.now).map(l=>l.changeId));
   const b=now('budget'),m=now('balanced'),p=now('premium');
   for(const t of TIERS){
    const lines=tierPlan(t,changes);
    if(lines.map(l=>l.changeId).join()!==ids.join())return false;
    for(const l of lines){
     const c=changes.find(x=>x.id===l.changeId)!;
     if(ALTERNATIVES[c.kind]?(l.alternative?.cost!==word[t]):l.alternative!==null)return false;
     if((c.kind==='paint'||c.kind==='electrical'||c.priority==='essential')&&!l.now)return false;
    }
   }
   return [...b].every(i=>m.has(i))&&[...m].every(i=>p.has(i))&&p.size===ids.length;
  }));
 });
});
