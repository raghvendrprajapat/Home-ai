// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import {decodeMask} from '../visualizer/mask';
import type {Pixels} from '../visualizer/photo-prep';
import {TestAiError} from '../visualizer/test-surface';
import {coverage,draftRequest,START_DRAFT} from './EditTools';
import {RedesignView} from './RedesignPage';
import {DesignProjects,MemoryDesignPort} from './design-projects';
import type {RedesignAi} from './redesign-client';

// D98 Claude-authored UI checks for editing a version: marking with the box tool on a 768×512 picture (the canvas is
// mapped 1:1 to the screen by a fake getBoundingClientRect), the request each tool sends, and the result kept as a child
// version whose pixels outside the mark are the edited version's own. Expected values are worked out by hand below.
const W=768,H=512;
const solid=(v:number):Pixels=>({width:W,height:H,data:new Uint8ClampedArray(W*H*4).fill(v)});
const BASE=solid(10),ANSWER=solid(200);
const AI_BLOB=()=>new Blob(['answer'],{type:'image/jpeg'}); // 6 bytes: the AI answer; everything else here is 1 byte
let urls=0;
beforeEach(()=>{
 urls=0;URL.createObjectURL=vi.fn(()=>`blob:test-${++urls}`);URL.revokeObjectURL=vi.fn();Element.prototype.scrollIntoView=vi.fn();
 HTMLCanvasElement.prototype.getBoundingClientRect=()=>({left:0,top:0,width:W,height:H,right:W,bottom:H,x:0,y:0,toJSON:()=>({})});
 localStorage.setItem('gharplan.roomAi.testCode','owner-code-2026');localStorage.setItem('gharplan.roomAi.testConsent.v1','2026-12-07T00:00:00.000Z');
});
afterEach(()=>{cleanup();localStorage.clear();});
type Tap=NonNullable<Parameters<typeof RedesignView>[0]['tap']>;
const setup=(edit?:RedesignAi['edit'],tap?:Tap)=>{
 const store=new DesignProjects(new MemoryDesignPort(),true);
 const ai={design:vi.fn(async()=>new Blob(['r'],{type:'image/jpeg'})),edit:vi.fn(edit??(async()=>AI_BLOB()))};
 const preview=vi.fn<(p:Pixels)=>Promise<Blob>>(async()=>new Blob(['p'],{type:'image/jpeg'}));
 const io={prepare:vi.fn(async()=>BASE),preview,thumb:vi.fn(async()=>new Blob(['t'],{type:'image/jpeg'})),decode:vi.fn(async(b:Blob)=>b.size===6?ANSWER:BASE)};
 render(<RedesignView locale="en" ai={ai} store={store} {...io} tap={tap}/>);
 return {store,ai,preview};
};
const designed=async()=>{
 await act(async()=>{fireEvent.change(screen.getByTestId('design-file'),{target:{files:[new File([new Uint8Array(8)],'room.jpg',{type:'image/jpeg'})]}});});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Make design'}));});
 fireEvent.click(screen.getByRole('button',{name:'Edit this version'}));
 return screen.getByTestId('design-edit');
};
const box=(x0:number,y0:number,x1:number,y1:number)=>{
 fireEvent.click(screen.getByRole('radio',{name:'Box'}));
 const canvas=screen.getByTestId('design-mask');
 fireEvent.pointerDown(canvas,{pointerId:1,clientX:x0,clientY:y0});
 fireEvent.pointerMove(canvas,{pointerId:1,clientX:x1,clientY:y1});
 fireEvent.pointerUp(canvas,{pointerId:1,clientX:x1,clientY:y1});
};
const apply=async()=>{await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Apply edit (1 paid AI call)'}));});};

it('Replace: nothing is sent until an area is marked; the marked box goes with the request; the answer is kept only inside it',async()=>{
 const {store,ai,preview}=setup();const panel=await designed();
 expect(within(panel).getByTestId('design-edit-hint').textContent).toBe('Mark something and swap it for a new piece.');
 expect(screen.getByTestId('design-mask')).toBeTruthy();
 expect(screen.queryByRole('slider',{name:'Before and after divider'})).toBeNull(); // the marking canvas replaces the slider
 await apply();
 expect(screen.getByTestId('design-note').textContent).toBe('Mark the area first (at least 0.2 % of the picture).');
 expect(ai.edit).not.toHaveBeenCalled();
 box(100,100,300,300);
 // 200 × 200 px of 768 × 512 = 40 000 / 393 216 = 10.17 %.
 expect(screen.getByTestId('design-edit-cover').textContent).toMatch(/^Marked: 10\.[12] % of the picture$/);
 fireEvent.click(within(panel).getByRole('radio',{name:'Armchair'}));
 fireEvent.click(within(panel).getByRole('radio',{name:'Velvet'}));
 preview.mockClear();
 await apply();
 expect(ai.edit).toHaveBeenCalledTimes(1);
 const [picture,request,mask]=ai.edit.mock.calls[0]!;
 expect(picture).toBe(BASE);
 expect(request).toEqual({action:'replace',item:'armchair',itemText:'',material:'velvet',colour:null,finish:null,keepLighting:true,level:null,density:null,lighting:null,text:'',style:null});
 expect(mask).toHaveLength(W*H);expect(Math.abs(coverage(mask!)-40_000/(W*H))).toBeLessThan(.002);
 expect(mask![150*W+150]).toBe(255);expect(mask![50*W+50]).toBe(0);
 // The kept picture: the edited version outside the mark, the AI answer inside it.
 const kept=preview.mock.calls[0]![0];
 expect(kept.data[(50*W+50)*4]).toBe(10);expect(kept.data[(150*W+150)*4]).toBe(200);
 const {versions}=await store.open((await store.list())[0]!.id),design=versions.find(v=>v.action==='design')!,edited=versions.find(v=>v.action==='edit')!;
 expect(edited).toMatchObject({number:2,parentId:design.id,edit:request});
 expect(decodeMask(edited.mask!,W*H)).toEqual(mask);
 expect((within(screen.getByTestId('design-tree')).getByRole('radio',{name:'Version 2: Replace'}) as HTMLInputElement).checked).toBe(true);
 expect(screen.getByTestId('design-edit-cover').textContent).toBe('Marked: 0 % of the picture'); // a new mark starts empty
});
it('Run again on an edit sends the same request and the same mark, as a sibling under the same version',async()=>{
 const {store,ai}=setup();await designed();
 fireEvent.click(screen.getByRole('radio',{name:'Remove'}));box(0,0,100,100);await apply();
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Run again'}));});
 expect(ai.edit).toHaveBeenCalledTimes(2);
 expect(ai.edit.mock.calls[1]![1]).toEqual(ai.edit.mock.calls[0]![1]);
 expect(ai.edit.mock.calls[1]![2]).toEqual(ai.edit.mock.calls[0]![2]);
 const edits=(await store.open((await store.list())[0]!.id)).versions.filter(v=>v.action==='edit');
 expect(edits.map(v=>v.number)).toEqual([2,3]);expect(edits[0]!.parentId).toBe(edits[1]!.parentId);
});
it('Remove refuses more than 60 % of the picture; Invert flips the mark; Undo steps back',async()=>{
 const {ai}=setup();const panel=await designed();
 fireEvent.click(within(panel).getByRole('radio',{name:'Remove'}));
 box(0,0,200,200);
 fireEvent.click(within(panel).getByRole('button',{name:'Invert'}));
 // 1 − 40 000 / 393 216 = 89.8 %.
 expect(screen.getByTestId('design-edit-cover').textContent).toBe('Marked: 89.8 % of the picture');
 await apply();
 expect(screen.getByTestId('design-note').textContent).toBe('Remove works on up to 60 % of the picture. Mark less.');
 expect(ai.edit).not.toHaveBeenCalled();
 fireEvent.click(within(panel).getByRole('button',{name:'Undo step'}));
 expect(screen.getByTestId('design-edit-cover').textContent).toBe('Marked: 10.2 % of the picture');
 fireEvent.click(within(panel).getByRole('button',{name:'Clear'}));
 expect(screen.getByTestId('design-edit-cover').textContent).toBe('Marked: 0 % of the picture');
});
it('whole-picture tools send no mask and keep the AI answer as it is',async()=>{
 const {ai,preview}=setup();const panel=await designed();
 fireEvent.click(within(panel).getByRole('radio',{name:'Lighting'}));
 expect(screen.queryByTestId('design-mask')).toBeNull();
 expect(screen.getByRole('slider',{name:'Before and after divider'})).toBeTruthy();
 fireEvent.click(within(panel).getByRole('radio',{name:'Cool night'}));
 preview.mockClear();await apply();
 expect(ai.edit.mock.calls[0]![1]).toMatchObject({action:'lighting',lighting:'night',level:null,density:null});
 expect(ai.edit.mock.calls[0]![2]).toBeNull();
 expect(preview).not.toHaveBeenCalled(); // nothing is composited
 fireEvent.click(within(panel).getByRole('radio',{name:'Furnish'}));fireEvent.click(within(panel).getByRole('radio',{name:'Minimal'}));
 await apply();
 expect(ai.edit.mock.calls[1]![1]).toMatchObject({action:'furnish',density:'minimal',style:'modern'}); // the edited version's style
});
it('Refine needs 3+ letters; the mark is optional; a failure keeps the mark so the user can try again',async()=>{
 const {ai}=setup(async()=>{throw new TestAiError('BUSY');});const panel=await designed();
 fireEvent.click(within(panel).getByRole('radio',{name:'Refine'}));
 expect(screen.queryByTestId('design-mask')).toBeNull();
 await apply();
 expect(screen.getByTestId('design-note').textContent).toBe('Write at least 3 letters.');
 fireEvent.change(within(panel).getByRole('textbox',{name:/What should change/}),{target:{value:'  warmer rug  '}});
 fireEvent.click(within(panel).getByRole('checkbox',{name:'Only in a marked area'}));
 box(10,10,110,60);await apply();
 expect(ai.edit.mock.calls[0]![1]).toMatchObject({action:'refine',text:'warmer rug'});
 expect(ai.edit.mock.calls[0]![2]).not.toBeNull();
 expect(screen.getByRole('alert').textContent).toBe('The AI is busy right now. Wait a minute, then tap the button again.');
 expect(screen.getByTestId('design-edit-cover').textContent).toBe('Marked: 1.3 % of the picture'); // 100 × 50 = 5 000 / 393 216
});
it('Brush: one finger paints a round-ended line; a second finger drops the stroke (pinch-zoom never paints)',async()=>{
 setup();await designed();
 const canvas=screen.getByTestId('design-mask');
 fireEvent.change(screen.getByRole('slider',{name:'Brush size'}),{target:{value:'40'}});
 fireEvent.pointerDown(canvas,{pointerId:1,clientX:100,clientY:100});
 fireEvent.pointerMove(canvas,{pointerId:1,clientX:300,clientY:100});
 fireEvent.pointerUp(canvas,{pointerId:1,clientX:300,clientY:100});
 // A 200 px line, 40 px wide, with round ends: 200 × 40 + π × 20² = 9 257 px = 2.35 % of 393 216.
 expect(screen.getByTestId('design-edit-cover').textContent).toMatch(/^Marked: 2\.[34] % of the picture$/);
 fireEvent.pointerDown(canvas,{pointerId:2,clientX:400,clientY:300});
 fireEvent.pointerMove(canvas,{pointerId:2,clientX:600,clientY:300});
 fireEvent.pointerDown(canvas,{pointerId:3,clientX:500,clientY:400});
 fireEvent.pointerUp(canvas,{pointerId:2,clientX:600,clientY:300});fireEvent.pointerUp(canvas,{pointerId:3,clientX:500,clientY:400});
 expect(screen.getByTestId('design-edit-cover').textContent).toMatch(/^Marked: 2\.[34] % of the picture$/);
});
it('D99 Tap (AI): one tap sends the shown version and the point; the found surface joins the mark as one undo step',async()=>{
 // The stand-in answers a 300 × 200 wall from (0, 0): 60 000 / 393 216 = 15.26 % of the picture.
 const data=new Uint8Array(300*200).fill(255);
 const tap=vi.fn<Tap>(async()=>({box:{x0:0,y0:0,x1:300,y1:200},data}));
 const {ai}=setup(undefined,tap);const panel=await designed();
 fireEvent.click(within(panel).getByRole('radio',{name:'Recolour'}));
 expect(within(panel).getByTestId('design-edit-hint').textContent).toContain('tap them with AI');
 fireEvent.click(within(panel).getByRole('radio',{name:'Tap to select (AI)'}));
 expect(within(panel).queryByRole('slider',{name:'Brush size'})).toBeNull();
 const canvas=screen.getByTestId('design-mask');
 // A drag is not a tap: nothing is sent.
 fireEvent.pointerDown(canvas,{pointerId:1,clientX:100,clientY:100});fireEvent.pointerUp(canvas,{pointerId:1,clientX:160,clientY:100});
 expect(tap).not.toHaveBeenCalled();
 await act(async()=>{fireEvent.pointerDown(canvas,{pointerId:2,clientX:120,clientY:80});fireEvent.pointerUp(canvas,{pointerId:2,clientX:122,clientY:81});});
 expect(tap).toHaveBeenCalledTimes(1);
 const [picture,point]=tap.mock.calls[0]!;
 expect(picture).toBe(BASE);expect(point).toEqual([120,80]);
 expect(screen.getByTestId('design-tap-note').textContent).toBe('Added to the marked area. "Undo step" removes it.');
 expect(screen.getByTestId('design-edit-cover').textContent).toBe('Marked: 15.3 % of the picture');
 await apply();
 expect(ai.edit.mock.calls[0]![1]).toMatchObject({action:'recolour',colour:'#7a8f6a'});
 const mask=ai.edit.mock.calls[0]![2]!;expect(mask[199*W+299]).toBe(255);expect(mask[200*W+299]).toBe(0);
});
it('D99 Tap (AI): nothing found, and a provider problem, are said in words; Undo removes a tapped surface',async()=>{
 const tap=vi.fn<Tap>(async()=>null);setup(undefined,tap);const panel=await designed();
 fireEvent.click(within(panel).getByRole('radio',{name:'Tap to select (AI)'}));
 const canvas=screen.getByTestId('design-mask'),tapAt=async(x:number,y:number)=>{await act(async()=>{fireEvent.pointerDown(canvas,{pointerId:1,clientX:x,clientY:y});fireEvent.pointerUp(canvas,{pointerId:1,clientX:x,clientY:y});});};
 await tapAt(10,10);
 expect(screen.getByTestId('design-tap-note').textContent).toBe('Nothing was found there. Try another spot or use the brush.');
 tap.mockRejectedValueOnce(new TestAiError('NOT_SET_UP'));await tapAt(10,10);
 expect(screen.getByTestId('design-tap-note').textContent).toContain('AI is not set up on the server yet.');
 tap.mockResolvedValueOnce({box:{x0:0,y0:0,x1:10,y1:10},data:new Uint8Array(100).fill(255)});await tapAt(5,5);
 expect(screen.getByTestId('design-edit-cover').textContent).toBe('Marked: 0 % of the picture'); // 100 px = 0.03 %, shown rounded
 fireEvent.click(within(panel).getByRole('button',{name:'Undo step'}));
 expect((within(panel).getByRole('button',{name:'Undo step'}) as HTMLButtonElement).disabled).toBe(true);
});
it('without AI test mode there is no Tap (AI) choice',async()=>{
 setup();const panel=await designed();
 expect(within(panel).queryByRole('radio',{name:'Tap to select (AI)'})).toBeNull();
});
it('draftRequest: each tool sends only its own fields',()=>{
 expect(draftRequest({...START_DRAFT,tool:'recolour',by:'finish',finish:'lime',colour:'#ABCDEF'},.1,'zen')).toEqual({action:'recolour',item:null,itemText:'',material:null,colour:null,finish:'lime',keepLighting:true,level:null,density:null,lighting:null,text:'',style:null});
 expect(draftRequest({...START_DRAFT,tool:'recolour',colour:'#ABCDEF'},.1,null)).toMatchObject({colour:'#abcdef',finish:null});
 expect(draftRequest({...START_DRAFT,tool:'add',other:true,itemText:' jhoola '},.01,null)).toMatchObject({item:null,itemText:'jhoola'});
 expect(draftRequest({...START_DRAFT,tool:'add',other:true,itemText:'ab'},.01,null)).toBe('designEditNeedItem');
 expect(draftRequest({...START_DRAFT,tool:'replace'},.0019,null)).toBe('designEditNeedArea');
 expect(draftRequest({...START_DRAFT,tool:'remove'},.6,null)).toMatchObject({action:'remove'});
 expect(draftRequest({...START_DRAFT,tool:'furnish'},0,'custom')).toMatchObject({style:null}); // "my own style" words are not repeated
 expect(draftRequest({...START_DRAFT,tool:'declutter',level:'full'},0,null)).toMatchObject({level:'full',keepLighting:true});
});
