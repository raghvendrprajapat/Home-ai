import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import {TARGETS} from '../layers';
import type {LayerChange,LayerKind,Target} from '../layers';
import {addChange,changesFromLayers,cleanText,editChange,kindFromLayer,MAX_CHANGES,MAX_TEXT,mergeProposals,planned,waiting} from './changes';
import type {ChangeState,PlanChange,Proposal} from './changes';
import {CHANGE_KINDS} from './model';
import type {ChangeKind} from './model';
import {isPlanChange} from './plan-record';

// D109 builder tests (Claude-authored): the change list the plan is built from. Expected values are written by hand.
const counter=(prefix='c')=>{let n=0;return ()=>`${prefix}${++n}`;};
const change=(id:string,kind:ChangeKind,target:Target,state:ChangeState='confirmed',over:Partial<PlanChange>={}):PlanChange=>({
 id,kind,target,existing:'',desired:'',source:'customer',confidence:'certain',state,priority:'essential',material:null,colour:null,...over});
const wall:LayerChange={target:'wall',kind:'paint',material:'m_paint_blue',colour:'#bcd7ea',label:'Sky blue',ai:false};
const floor:LayerChange={target:'floor',kind:'pattern',material:'m_tile_vitrified',colour:null,label:'Vitrified tile 600x600',ai:true};

describe('D109 cleanText',()=>{
 it('single-spaces, removes control characters, normalises and cuts at 80 characters',()=>{
  expect(cleanText('  a\tb\u0000c\n\n d  ')).toBe('a b c d');
  expect(cleanText('é')).toBe('é');
  expect(cleanText('x'.repeat(100))).toBe('x'.repeat(80));
  expect(cleanText(`${'y'.repeat(79)} z`)).toBe('y'.repeat(79));
  expect(cleanText(42)).toBe('');
  expect(cleanText(null)).toBe('');
  expect(MAX_TEXT).toBe(80);
 });
 it('output is always short, trimmed, single-spaced and free of control characters (property)',()=>{
  fc.assert(fc.property(fc.string({maxLength:200,unit:'binary'}),raw=>{
   const t=cleanText(raw);
   return t.length<=80&&t===t.trim()&&!/\s\s/.test(t)&&!/\p{Cc}/u.test(t);
  }));
 });
});

describe('D109 kind of work from a Visualizer layer',()=>{
 it('maps each area type and material to the work it needs',()=>{
  const cases:[Target,LayerKind,string,ChangeKind][]=[
   ['wall','picture','upload','decor'],
   ['floor','picture','m_tile_vitrified','decor'],
   ['wardrobe','paint','custom','wardrobe-finish'],
   ['cabinet','pattern','m_wood_oak','cabinet-finish'],
   ['furniture','pattern','m_fabric_grey','furniture'],
   ['wall','paint','m_paint_blue','paint'],
   ['other','paint','custom','paint'],
   ['ceiling','pattern','m_gypsum_plain','ceiling'],
   ['wall','pattern','m_wallpaper_floral','wallpaper'],
   ['floor','pattern','m_marble_white','marble-look'],
   ['wall','pattern','m_marble_white','wall-tiles'],
   ['floor','pattern','m_wood_oak','wood-flooring'],
   ['door','pattern','m_wood_oak','laminate'],
   ['floor','pattern','m_tile_vitrified','floor-tiles'],
   ['wall','pattern','m_tile_ceramic','wall-tiles'],
   ['door','pattern','m_tile_ceramic','laminate'],
   ['other','pattern','m_tile_ceramic','other'],
  ];
  for(const [target,kind,material,want] of cases)expect(kindFromLayer({target,kind,material}),`${target}/${kind}/${material}`).toBe(want);
 });
 it('a picture is always decor and a Visualizer layer never becomes electrical work (property)',()=>{
  fc.assert(fc.property(fc.constantFrom(...TARGETS),fc.constantFrom<LayerKind>('paint','pattern','picture'),fc.stringMatching(/^(m_[a-z0-9_]{1,12}|custom|upload)$/),(target,kind,material)=>{
   const k=kindFromLayer({target,kind,material});
   return CHANGE_KINDS.includes(k)&&k!=='electrical'&&(kind!=='picture'||k==='decor');
  }));
 });
});

describe('D109 changes from the Visualizer',()=>{
 it('makes one confirmed, certain change per valid layer, in order',()=>{
  const out=changesFromLayers([wall,{...wall,target:'roof'} as unknown as LayerChange,floor],counter());
  expect(out).toEqual([
   {id:'c1',kind:'paint',target:'wall',existing:'',desired:'Sky blue',source:'visualizer',confidence:'certain',state:'confirmed',priority:'essential',material:'m_paint_blue',colour:'#bcd7ea'},
   {id:'c2',kind:'floor-tiles',target:'floor',existing:'',desired:'Vitrified tile 600x600',source:'visualizer',confidence:'certain',state:'confirmed',priority:'essential',material:'m_tile_vitrified',colour:null},
  ]);
  expect(planned(out)).toEqual(out);
  expect(waiting(out)).toEqual([]);
  expect(out.every(isPlanChange)).toBe(true);
 });
});

describe('D109 AI proposals',()=>{
 const base=[change('v1','paint','wall','confirmed',{source:'visualizer',desired:'Sky blue'}),change('k1','floor-tiles','floor','retained'),change('x1','wallpaper','wall','removed')];
 it('adds a new AI guess as proposed (not planned) until the customer confirms it',()=>{
  const p:Proposal={kind:'ceiling',target:'ceiling',existing:' plain   white ',desired:'False ceiling',confidence:'medium'};
  const out=mergeProposals(base,[p],counter('a'));
  expect(out.slice(0,3)).toEqual(base);
  expect(out[3]).toEqual({id:'a1',kind:'ceiling',target:'ceiling',existing:'plain white',desired:'False ceiling',source:'ai',confidence:'medium',state:'proposed',
   priority:'optional',material:null,colour:null});
  expect(planned(out).map(c=>c.id)).toEqual(['v1']);
  expect(waiting(out).map(c=>c.id)).toEqual(['a1']);
  // The customer says yes: now it is planned.
  const yes=editChange(out,'a1',{state:'confirmed'});
  expect(planned(yes).map(c=>c.id)).toEqual(['v1','a1']);
  expect(waiting(yes)).toEqual([]);
 });
 it('only fills empty "existing" words of a matching change; never replaces the customer\'s or the Visualizer\'s record',()=>{
  const out=mergeProposals(base,[{kind:'paint',target:'wall',existing:'Old cream paint',desired:'Bright red',confidence:'high'}],counter('a'));
  expect(out).toHaveLength(3);
  expect(out[0]).toEqual({...base[0],existing:'Old cream paint'});
  const again=mergeProposals(out,[{kind:'paint',target:'wall',existing:'Something else',desired:'Green',confidence:'high'}],counter('a'));
  expect(again).toEqual(out);
 });
 it('never re-adds or revives something kept as it is or removed',()=>{
  const out=mergeProposals(base,[{kind:'floor-tiles',target:'floor',existing:'',desired:'Marble',confidence:'high'},{kind:'wallpaper',target:'wall',existing:'',desired:'Floral',confidence:'low'}],counter('a'));
  expect(out).toEqual(base);
  expect(planned(out).map(c=>c.id)).toEqual(['v1']);
 });
 it('skips proposals with an unknown kind or area type and de-duplicates within one batch',()=>{
  const bad=[{kind:'plumbing',target:'wall',existing:'',desired:'',confidence:'low'},{kind:'paint',target:'roof',existing:'',desired:'',confidence:'low'}] as unknown as Proposal[];
  expect(mergeProposals(base,bad,counter('a'))).toEqual(base);
  const two:Proposal[]=[{kind:'decor',target:'wall',existing:'',desired:'Frame',confidence:'low'},{kind:'decor',target:'wall',existing:'',desired:'Clock',confidence:'low'}];
  const out=mergeProposals(base,two,counter('a'));
  expect(out).toHaveLength(4);
  expect(out[3]!.desired).toBe('Frame');
 });
 it('stops at 20 changes',()=>{
  expect(MAX_CHANGES).toBe(20);
  const full=Array.from({length:19},(_,i)=>change(`f${i}`,'other',TARGETS[i%TARGETS.length]!,'confirmed'));
  const out=mergeProposals(full,[{kind:'decor',target:'wall',existing:'',desired:'',confidence:'low'},{kind:'ceiling',target:'ceiling',existing:'',desired:'',confidence:'low'}],counter('a'));
  expect(out).toHaveLength(20);
  expect(out[19]!.kind).toBe('decor');
 });
 it('an untrusted AI proposal can never arrive as "certain" or with a confidence the plan record refuses',()=>{
  // Proposals come from the AI (untrusted): kind and area are checked at run time, so confidence must be too.
  const raw=[{kind:'decor',target:'wall',existing:'',desired:'Frame',confidence:'certain'},{kind:'ceiling',target:'ceiling',existing:'',desired:'',confidence:'very sure'}] as unknown as Proposal[];
  const out=mergeProposals([],raw,counter('a'));
  for(const c of out){
   expect(c.confidence,c.id).not.toBe('certain');
   expect(isPlanChange(c),c.id).toBe(true);
  }
 });
 it('never changes or removes existing entries and never exceeds 20 (property)',()=>{
  const target=fc.constantFrom(...TARGETS),kind=fc.constantFrom(...CHANGE_KINDS);
  const state=fc.constantFrom<ChangeState>('proposed','confirmed','retained','removed');
  const listArb=fc.array(fc.record({kind,target,state,existing:fc.constantFrom('','Old tiles')}),{maxLength:22}).map(xs=>xs.map((x,i)=>change(`e${i}`,x.kind,x.target,x.state,{existing:x.existing})));
  const propArb=fc.array(fc.record({kind,target,existing:fc.string({maxLength:20}),desired:fc.string({maxLength:20}),confidence:fc.constantFrom<Proposal['confidence']>('high','medium','low')}),{maxLength:30});
  fc.assert(fc.property(listArb,propArb,(list,props)=>{
   const out=mergeProposals(list,props,counter('n'));
   if(out.length>Math.max(MAX_CHANGES,list.length))return false;
   for(let i=0;i<list.length;i++){
    const before=list[i]!,after=out[i]!;
    if(after.id!==before.id||after.state!==before.state||after.kind!==before.kind||after.target!==before.target||after.desired!==before.desired
     ||after.source!==before.source||after.confidence!==before.confidence||after.priority!==before.priority||after.material!==before.material||after.colour!==before.colour)return false;
    if(before.existing&&after.existing!==before.existing)return false;
   }
   const added=out.slice(list.length);
   const keys=out.map(c=>`${c.kind}|${c.target}`);
   return added.every(c=>c.state==='proposed'&&c.source==='ai'&&c.confidence!=='certain')&&planned(out).length===planned(list).length
    &&new Set(keys.slice(list.length)).size===added.length&&added.every(c=>!list.some(l=>l.kind===c.kind&&l.target===c.target));
  }));
 });
});

describe('D109 customer edits',()=>{
 const list=[change('a','paint','wall'),change('b','floor-tiles','floor','proposed')];
 it('edits only the named change, cleans text and ignores unknown values',()=>{
  const out=editChange(list,'a',{desired:'  Warm\twhite ',existing:'Old\u0000blue',kind:'wallpaper',priority:'optional'});
  expect(out[0]).toEqual({...list[0],kind:'wallpaper',desired:'Warm white',existing:'Old blue',priority:'optional'});
  expect(out[1]).toBe(list[1]);
  const ignored=editChange(list,'a',{kind:'plumbing' as ChangeKind,target:'roof' as Target,priority:'urgent' as PlanChange['priority']});
  expect(ignored[0]).toEqual(list[0]);
  expect(editChange(list,'nope',{desired:'x'})).toEqual(list);
  expect(editChange(list,'b',{state:'retained'})[1]!.state).toBe('retained');
 });
 it('a retained change is never planned',()=>{
  const out=editChange(list,'a',{state:'retained'});
  expect(planned(out)).toEqual([]);
  expect(waiting(out).map(c=>c.id)).toEqual(['b']);
 });
 it('a change added by hand is confirmed at once with the usual area type and priority, up to 20',()=>{
  const out=addChange([],'ceiling',counter('h'),'  Gypsum   ceiling ');
  expect(out).toEqual([{id:'h1',kind:'ceiling',target:'ceiling',existing:'',desired:'Gypsum ceiling',source:'customer',confidence:'certain',state:'confirmed',priority:'optional',material:null,colour:null}]);
  expect(addChange([],'electrical',counter('h'))[0]).toMatchObject({target:'other',priority:'essential',state:'confirmed'});
  expect(addChange([],'plumbing' as ChangeKind,counter('h'))).toEqual([]);
  const full=Array.from({length:20},(_,i)=>change(`f${i}`,'decor','wall'));
  const same=addChange(full,'paint',counter('h'));
  expect(same).toEqual(full);
  expect(same).not.toBe(full);
 });
});

describe('regression: editChange keeps only known states (builder fix)', () => {
  it('an unknown state from outside the types is ignored', () => {
    const list=addChange([],'paint',()=>'x1');
    const out=editChange(list,'x1',{state:'finished' as unknown as 'confirmed'});
    expect(out[0]!.state).toBe('confirmed');
  });
});
