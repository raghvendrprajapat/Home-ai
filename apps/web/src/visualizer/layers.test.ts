import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import {IDBFactory} from 'fake-indexeddb';
import {aiSurface,isLayerChange,isLayerList,layerLabel,MAX_LAYERS,TARGETS} from './layers';
import type {LayerChange} from './layers';
import {isRoomSession,openRoomSessions} from './room-sessions';
import type {RoomSession} from './room-sessions';
import {encodeMask} from './mask';

// D109 Claude-authored builder tests: change records of a layered design and their place in a saved session.
const wall:LayerChange={target:'wall',kind:'paint',material:'m_paint_blue',colour:'#bcd7ea',label:'Sky blue',ai:false};
const floor:LayerChange={target:'floor',kind:'pattern',material:'m_tile_vitrified',colour:null,label:'Vitrified tile 600x600',ai:true};

describe('D109 layer change records',()=>{
 it('maps every area type to the three surfaces the AI preview knows',()=>{
  expect(TARGETS.map(aiSurface)).toEqual(['wall','floor','other','other','other','other','other','other']);
 });
 it('accepts what the Visualizer writes and refuses anything else',()=>{
  expect([wall,floor,{...wall,material:'custom',colour:'#000000'},{...floor,material:'upload'}].every(isLayerChange)).toBe(true);
  const bad:unknown[]=[null,{},{...wall,target:'roof'},{...wall,kind:'glue'},{...wall,material:'http://x'},{...wall,colour:'blue'},{...wall,colour:'#BCD7EA'},
   {...wall,label:'x'.repeat(41)},{...wall,ai:'yes'},{...wall,material:'m_'+'a'.repeat(41)}];
  for(const v of bad)expect(isLayerChange(v),JSON.stringify(v)).toBe(false);
  expect(isLayerList(Array.from({length:MAX_LAYERS},()=>wall))).toBe(true);
  expect(isLayerList(Array.from({length:MAX_LAYERS+1},()=>wall))).toBe(false);
  expect(isLayerList('wall')).toBe(false);
 });
 it('labels are single-spaced and never longer than 40 characters (property)',()=>{
  fc.assert(fc.property(fc.string({maxLength:120}),raw=>{const l=layerLabel(raw);return l.length<=40&&!/\s\s/.test(l)&&l===l.trim();}));
  expect(layerLabel('  Sky   blue  ')).toBe('Sky blue');
 });
});

describe('D109 sessions keep the changes of each option',()=>{
 const session=(changes?:unknown):RoomSession=>({id:'s1',savedAt:1,width:4,height:2,photo:Uint8Array.of(1,2,3),mask:encodeMask(new Uint8Array(8)),plane:null,
  options:[{id:'o1',label:'Option A',jpeg:Uint8Array.of(9),...(changes===undefined?{}:{changes:changes as LayerChange[]})}]});
 it('accepts options without changes (saved before D109) and with valid changes; refuses damaged ones',()=>{
  expect(isRoomSession(session())).toBe(true);
  expect(isRoomSession(session([wall,floor]))).toBe(true);
  expect(isRoomSession(session([{...wall,target:'roof'}]))).toBe(false);
  expect(isRoomSession(session('wall'))).toBe(false);
 });
 it('round-trips the changes through IndexedDB exactly',async()=>{
  const store=(await openRoomSessions(new IDBFactory(),'layers-test'))!;
  await store.save(session([wall,floor]),Uint8Array.of(1));
  expect((await store.open('s1')).options[0]!.changes).toEqual([wall,floor]);
 });
});
