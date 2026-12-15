import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import {TARGETS} from '../layers';
import {CHANGE_KINDS,HELPS,isChangeKind,isHelp,isPhase,isPriority,maxHelp,PHASES,PRIORITIES,RULES} from './model';
import type {ChangeKind,Help} from './model';

// D109 builder tests (Claude-authored): the fixed rule table that always wins over the AI. Expected values are the
// safety rules as written in the D109 brief, not values read back from the table.
describe('D109 rule table',()=>{
 it('electrical and ceiling work always need a professional and are structural',()=>{
  expect(RULES.electrical.help).toBe('pro-required');
  expect(RULES.electrical.structural).toBe(true);
  expect(RULES.ceiling.help).toBe('pro-required');
  expect(RULES.ceiling.structural).toBe(true);
 });
 it('only paint, wallpaper, lighting decor and decor are DIY; nothing structural is DIY',()=>{
  const diy=CHANGE_KINDS.filter(k=>RULES[k].help==='diy').sort();
  expect(diy).toEqual(['decor','lighting-decor','paint','wallpaper']);
  for(const k of CHANGE_KINDS)if(RULES[k].structural)expect(RULES[k].help,k).toBe('pro-required');
 });
 it('has one well-formed rule for every kind of work',()=>{
  expect(Object.keys(RULES).sort()).toEqual([...CHANGE_KINDS].sort());
  expect(new Set(CHANGE_KINDS).size).toBe(15);
  for(const k of CHANGE_KINDS){
   const r=RULES[k];
   expect(isHelp(r.help)&&isPhase(r.phase)&&isPriority(r.priority)&&TARGETS.includes(r.target),k).toBe(true);
   expect(['wall-area','floor-area','ceiling-area','front-area','item-size','none']).toContain(r.measure);
   expect(Number.isFinite(r.rank)).toBe(true);
  }
 });
 it('site work (phase B) comes before surfaces (C) and finishing (D)',()=>{
  expect(PHASES).toEqual(['A','B','C','D']);
  expect(RULES.electrical.phase).toBe('B');
  expect(RULES.ceiling.phase).toBe('B');
  expect(RULES.paint.phase).toBe('C');
  expect(RULES['floor-tiles'].phase).toBe('C');
  expect(RULES.furniture.phase).toBe('D');
  // Wet and heavy work before paint inside phase C.
  expect(RULES['wall-tiles'].rank).toBeLessThan(RULES.paint.rank);
  expect(RULES['floor-tiles'].rank).toBeLessThan(RULES.paint.rank);
 });
 it('measures the right thing for each kind',()=>{
  expect(RULES.paint.measure).toBe('wall-area');
  expect(RULES['floor-tiles'].measure).toBe('floor-area');
  expect(RULES.ceiling.measure).toBe('ceiling-area');
  expect(RULES['wardrobe-finish'].measure).toBe('front-area');
  expect(RULES.furniture.measure).toBe('item-size');
  expect(RULES.electrical.measure).toBe('none');
 });
});

describe('D109 help levels and guards',()=>{
 it('maxHelp picks the greater help level',()=>{
  expect(HELPS).toEqual(['diy','pro-recommended','pro-required']);
  expect(maxHelp('diy','diy')).toBe('diy');
  expect(maxHelp('diy','pro-recommended')).toBe('pro-recommended');
  expect(maxHelp('pro-recommended','diy')).toBe('pro-recommended');
  expect(maxHelp('pro-required','diy')).toBe('pro-required');
  expect(maxHelp('pro-recommended','pro-required')).toBe('pro-required');
 });
 it('maxHelp is commutative, idempotent and never below either input (property)',()=>{
  const help=fc.constantFrom<Help>(...HELPS);
  fc.assert(fc.property(help,help,help,(a,b,c)=>{
   const m=maxHelp(a,b);
   return m===maxHelp(b,a)&&maxHelp(a,a)===a&&HELPS.indexOf(m)>=HELPS.indexOf(a)&&HELPS.indexOf(m)>=HELPS.indexOf(b)&&(m===a||m===b)
    &&maxHelp(maxHelp(a,b),c)===maxHelp(a,maxHelp(b,c));
  }));
 });
 it('guards accept the listed values only',()=>{
  for(const k of CHANGE_KINDS)expect(isChangeKind(k)).toBe(true);
  for(const p of PRIORITIES)expect(isPriority(p)).toBe(true);
  for(const v of ['plumbing','Paint','',null,undefined,1,{}])expect(isChangeKind(v as ChangeKind)).toBe(false);
  for(const v of ['expert','DIY',null,0])expect(isHelp(v)).toBe(false);
  for(const v of ['E','a',null,1])expect(isPhase(v)).toBe(false);
  for(const v of ['urgent','',null])expect(isPriority(v)).toBe(false);
 });
});
