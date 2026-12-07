// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import type {Pixels} from '../visualizer/photo-prep';
import {TestAiError} from '../visualizer/test-surface';
import {MAX_VERSIONS,RedesignView} from './RedesignPage';
import type {RedesignAi} from './redesign-client';

// D95 Claude-authored UI checks for AI Redesign with a fake AI (no network, no canvas). The real browser flow with the
// start screen runs in tests/e2e-start/redesign.spec.ts.
const photo:Pixels={width:40,height:30,data:new Uint8ClampedArray(40*30*4)};
let urls=0;
beforeEach(()=>{
 urls=0;
 URL.createObjectURL=vi.fn(()=>`blob:test-${++urls}`);URL.revokeObjectURL=vi.fn();
 Element.prototype.scrollIntoView=vi.fn();
});
afterEach(()=>{cleanup();localStorage.clear();});
const prepare=vi.fn(async()=>photo),preview=vi.fn(async()=>new Blob(['p'],{type:'image/jpeg'}));
const fakeAi=(impl?:RedesignAi['design'])=>({design:vi.fn(impl??(async()=>new Blob(['r'],{type:'image/jpeg'})))});
const pickPhoto=async()=>{
 await act(async()=>{fireEvent.change(screen.getByTestId('design-file'),{target:{files:[new File([new Uint8Array(8)],'room.jpg',{type:'image/jpeg'})]}});});
 await screen.findByRole('img',{name:'Your photo'});
};
const ready=()=>{localStorage.setItem('gharplan.roomAi.testCode','owner-code-2026');localStorage.setItem('gharplan.roomAi.testConsent.v1','2026-12-07T00:00:00.000Z');};

it('AI off: every choice is visible but Make design is disabled, with an honest note',()=>{
 render(<RedesignView locale="en" ai={null} prepare={prepare} preview={preview}/>);
 expect(screen.getByTestId('design-off').textContent).toContain('AI is not switched on in this app yet.');
 expect((screen.getByRole('button',{name:'Make design'}) as HTMLButtonElement).disabled).toBe(true);
 for(const name of [/^Inside a room/,'Living room','Modern',/^Keep the structure/])expect((screen.getByRole('radio',{name}) as HTMLInputElement).checked).toBe(true);
 expect(screen.queryByText(/paid AI picture/)).toBeNull();
});
it('changing what is in the photo changes the list of spaces and picks the first one',()=>{
 render(<RedesignView locale="en" ai={null} prepare={prepare} preview={preview}/>);
 fireEvent.click(screen.getByRole('radio',{name:/Outside of a building/}));
 expect(screen.queryByRole('radio',{name:'Living room'})).toBeNull();
 expect((screen.getByRole('radio',{name:'House'}) as HTMLInputElement).checked).toBe(true);
 fireEvent.click(screen.getByRole('radio',{name:/Garden or terrace/}));
 expect((screen.getByRole('radio',{name:'Garden with lawn'}) as HTMLInputElement).checked).toBe(true);
});
it('first use: photo needed, then the private code, then the redesign consent; only then ONE design with the chosen ids',async()=>{
 const ai=fakeAi();render(<RedesignView locale="en" ai={ai} prepare={prepare} preview={preview}/>);
 fireEvent.click(screen.getByRole('button',{name:'Make design'}));
 expect(screen.getByTestId('design-note').textContent).toBe('Choose a photo first.');
 await pickPhoto();
 fireEvent.click(screen.getByRole('radio',{name:'Bedroom'}));fireEvent.click(screen.getByRole('radio',{name:'Japandi'}));
 fireEvent.click(screen.getByRole('radio',{name:'Calm'}));fireEvent.click(screen.getByRole('radio',{name:'Sage green'}));
 fireEvent.click(screen.getByRole('radio',{name:/^Balanced/}));
 fireEvent.change(screen.getByRole('textbox',{name:/Anything else/}),{target:{value:'more plants'}});
 fireEvent.click(screen.getByRole('button',{name:'Make design'}));
 fireEvent.change(screen.getByLabelText('Private AI code'),{target:{value:'owner-code-2026'}});
 fireEvent.click(screen.getByRole('button',{name:'Use this code'}));
 const consent=screen.getByTestId('ai-consent');
 expect(consent.textContent).toContain('To make a design, GharPlan sends your photo, the choices you picked and any extra words you typed to OpenAI.');
 expect(ai.design).not.toHaveBeenCalled();
 await act(async()=>{fireEvent.click(within(consent).getByRole('button',{name:'I agree, continue'}));});
 expect(ai.design).toHaveBeenCalledTimes(1);
 expect(ai.design.mock.calls[0]![1]).toEqual({mode:'interior',space:'bedroom',style:'japandi',mood:'calm',palette:'sage',strictness:'balanced',note:'more plants'});
 await screen.findByTestId('design-result');
 expect(screen.getByRole('img',{name:'AI design: Japandi'}).getAttribute('src')).toMatch(/^blob:test-/);
 expect(screen.getByRole('slider',{name:'Before and after divider'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'Make another version'})).toBeTruthy();
});
it('versions: each design is kept (at most 6, the oldest URL is released) and can be shown again',async()=>{
 ready();const ai=fakeAi();render(<RedesignView locale="en" ai={ai} prepare={prepare} preview={preview}/>);await pickPhoto();
 for(let i=0;i<MAX_VERSIONS+1;i++)await act(async()=>{fireEvent.click(screen.getByRole('button',{name:i?'Make another version':'Make design'}));});
 expect(ai.design).toHaveBeenCalledTimes(7);
 const versions=screen.getAllByRole('radio',{name:/^Version \d: Modern$/});
 expect(versions).toHaveLength(6);
 expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-2'); // test-1 is the photo, test-2 the first design
 fireEvent.click(versions[0]!);
 expect(screen.getByTestId('design-image').getAttribute('src')).toBe('blob:test-3');
});
it('a wrong code asks again (and forgets the stored one); other problems show the same words as AI preview',async()=>{
 ready();
 const ai=fakeAi(async()=>{throw new TestAiError('WRONG_CODE');});
 render(<RedesignView locale="en" ai={ai} prepare={prepare} preview={preview}/>);await pickPhoto();
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Make design'}));});
 expect(screen.getByTestId('ai-code-wrong')).toBeTruthy();
 expect(localStorage.getItem('gharplan.roomAi.testCode')).toBeNull();
 cleanup();ready();
 render(<RedesignView locale="en" ai={fakeAi(async()=>{throw new TestAiError('NOT_SET_UP');})} prepare={prepare} preview={preview}/>);await pickPhoto();
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Make design'}));});
 expect(screen.getByRole('alert').textContent).toContain('AI is not set up on the server yet.');
});
it('while working: phase text and Cancel; cancelling says so honestly',async()=>{
 ready();
 const ai=fakeAi((_p,_c,signal,onPhase)=>new Promise((_resolve,reject)=>{onPhase?.('uploading',42);signal.addEventListener('abort',()=>reject(new DOMException('x','AbortError')));}));
 render(<RedesignView locale="en" ai={ai} prepare={prepare} preview={preview}/>);await pickPhoto();
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Make design'}));});
 expect(screen.getByTestId('design-status').textContent).toBe('Sending the photo… 42%');
 expect((screen.getByRole('button',{name:'Change photo'}) as HTMLButtonElement).disabled).toBe(true);
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Cancel'}));});
 expect(screen.getByTestId('design-note').textContent).toContain('Stopped.');
 expect(screen.getByRole('button',{name:'Make design'})).toBeTruthy();
});
it('save hands the shown version and the photo to the saver; a bad photo file shows the photo problem',async()=>{
 ready();const save=vi.fn(async()=>'requested' as const);
 render(<RedesignView locale="en" ai={fakeAi()} prepare={prepare} preview={preview} save={save} canShare={false}/>);await pickPhoto();
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Make design'}));});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Save image'}));});
 expect(save).toHaveBeenCalledWith(expect.any(Blob),photo,'GharPlan preview · approximate',false,'AI Redesign');
 expect(screen.getByTestId('design-note').textContent).toBe('Image download started. Check your Downloads.');
 expect(screen.queryByRole('button',{name:'Share image'})).toBeNull();
 prepare.mockRejectedValueOnce(new Error('type'));
 await act(async()=>{fireEvent.change(screen.getByTestId('design-file'),{target:{files:[new File(['x'],'a.txt',{type:'text/plain'})]}});});
 expect(screen.getByRole('alert').textContent).toBe('This file is not a picture. Choose a JPG or PNG photo.');
});
it('Hindi: the steps and choices are in Hindi',()=>{
 render(<RedesignView locale="hi" ai={null} prepare={prepare} preview={preview}/>);
 expect(screen.getByRole('heading',{name:/फ़ोटो में क्या है\?/})).toBeTruthy();
 expect(screen.getByRole('radio',{name:'पूजा घर'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'डिज़ाइन बनाएँ'})).toBeTruthy();
});
