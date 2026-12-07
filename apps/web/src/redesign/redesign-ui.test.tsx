// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,within} from '@testing-library/react';
import type {Pixels} from '../visualizer/photo-prep';
import {TestAiError} from '../visualizer/test-surface';
import {designFileProblem,MAX_VERSIONS,RedesignView} from './RedesignPage';
import type {RedesignAi} from './redesign-client';

// D95 Claude-authored UI checks for AI Redesign with a fake AI (no network, no canvas). The real browser flow with the
// start screen runs in tests/e2e-start/redesign.spec.ts.
const photo:Pixels={width:768,height:512,data:new Uint8ClampedArray(4)}; // only the size is read in these tests
let urls=0;
beforeEach(()=>{
 urls=0;
 URL.createObjectURL=vi.fn(()=>`blob:test-${++urls}`);URL.revokeObjectURL=vi.fn();
 Element.prototype.scrollIntoView=vi.fn();
});
afterEach(()=>{cleanup();localStorage.clear();});
const prepare=vi.fn<(file:File,limits:{maxBytes:number;minShort:number})=>Promise<Pixels>>(async()=>photo),preview=vi.fn(async()=>new Blob(['p'],{type:'image/jpeg'}));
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
 for(const name of [/^Inside a room/,'Living room','Modern',/^Strict/])expect((screen.getByRole('radio',{name}) as HTMLInputElement).checked).toBe(true);
 expect(screen.queryByText(/paid AI picture/)).toBeNull();
});
it('changing what is in the photo changes the list of spaces and picks the first one; garden has an optional type',()=>{
 render(<RedesignView locale="en" ai={null} prepare={prepare} preview={preview}/>);
 expect(screen.getAllByRole('radio',{name:/./}).filter(r=>(r as HTMLInputElement).name==='design-space')).toHaveLength(16);
 fireEvent.click(screen.getByRole('radio',{name:/Outside of a building/}));
 expect(screen.queryByRole('radio',{name:'Living room'})).toBeNull();
 expect(screen.getAllByRole('radio',{name:/./}).filter(r=>(r as HTMLInputElement).name==='design-space')).toHaveLength(19);
 expect((screen.getByRole('radio',{name:'Villa'}) as HTMLInputElement).checked).toBe(true);
 fireEvent.click(screen.getByRole('radio',{name:/Garden or outdoor space/}));
 const type=screen.getByRole('group',{name:'Type (optional)'});
 expect((within(type).getByRole('radio',{name:'Any'}) as HTMLInputElement).checked).toBe(true);
 expect(within(type).getByRole('radio',{name:'Rooftop'})).toBeTruthy();
});
it('garden: at most 6 elements (the rest are disabled until one is removed) and a care level are sent with the design',async()=>{
 ready();const ai=fakeAi();render(<RedesignView locale="en" ai={ai} prepare={prepare} preview={preview}/>);await pickPhoto();
 fireEvent.click(screen.getByRole('radio',{name:/Garden or outdoor space/}));
 fireEvent.click(screen.getByRole('radio',{name:'Backyard'}));
 for(const name of ['Lawn','Flower beds','Trees','Path','Deck','Pergola'])fireEvent.click(screen.getByRole('checkbox',{name}));
 expect((screen.getByRole('checkbox',{name:'Water feature'}) as HTMLInputElement).disabled).toBe(true);
 expect(screen.getByText('You can pick up to 6.')).toBeTruthy();
 fireEvent.click(screen.getByRole('checkbox',{name:'Deck'}));
 expect((screen.getByRole('checkbox',{name:'Water feature'}) as HTMLInputElement).disabled).toBe(false);
 fireEvent.click(screen.getByRole('checkbox',{name:'Water feature'}));
 fireEvent.click(screen.getByRole('radio',{name:'Low care'}));
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Make design'}));});
 expect(ai.design.mock.calls[0]![1]).toEqual({mode:'garden',space:'backyard',style:'modern',custom:'',mood:null,palette:null,strictness:'strict',elements:['lawn','flowerbeds','trees','path','pergola','water'],maintenance:'low'});
});
it('my own style: needs 3+ letters before anything is sent; the words go with the design; a preset shows its description',async()=>{
 ready();const ai=fakeAi();render(<RedesignView locale="en" ai={ai} prepare={prepare} preview={preview}/>);await pickPhoto();
 expect(screen.getByTestId('design-style-description').textContent).toBe('Clean lines, simple shapes, calm base with one accent.');
 fireEvent.click(screen.getByRole('radio',{name:'My own style'}));
 expect(screen.queryByTestId('design-style-description')).toBeNull();
 const words=screen.getByRole('textbox',{name:/Describe your style/});
 expect(words.getAttribute('maxlength')).toBe('300');
 fireEvent.change(words,{target:{value:' ab '}});
 fireEvent.click(screen.getByRole('button',{name:'Make design'}));
 expect(screen.getByTestId('design-note').textContent).toBe('Write at least 3 letters for your own style, or pick a style above.');
 expect(ai.design).not.toHaveBeenCalled();
 fireEvent.change(words,{target:{value:' teak wood and jaali screens '}});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Make design'}));});
 expect(ai.design.mock.calls[0]![1]).toMatchObject({style:'custom',custom:'teak wood and jaali screens'});
 expect(screen.getByRole('img',{name:'AI design: My own style'})).toBeTruthy();
});
it('photo rules: type and 25 MB are checked before opening; the limits are handed to the decoder; a 3:1+ photo is refused',async()=>{
 const mb=1024*1024;
 expect(designFileProblem({type:'image/webp',size:mb,name:'a.webp'})).toBeNull();
 expect(designFileProblem({type:'image/heic',size:mb,name:'a.heic'})).toBeNull();
 expect(designFileProblem({type:'',size:mb,name:'IMG_1.HEIC'})).toBeNull();
 expect(designFileProblem({type:'image/gif',size:mb,name:'a.gif'})).toBe('type');
 expect(designFileProblem({type:'',size:mb,name:'a.txt'})).toBe('type');
 expect(designFileProblem({type:'image/jpeg',size:25*mb,name:'a.jpg'})).toBeNull();
 expect(designFileProblem({type:'image/jpeg',size:25*mb+1,name:'a.jpg'})).toBe('size');
 expect(designFileProblem({type:'image/jpeg',size:0,name:'a.jpg'})).toBe('size');
 render(<RedesignView locale="en" ai={null} prepare={prepare} preview={preview}/>);
 await act(async()=>{fireEvent.change(screen.getByTestId('design-file'),{target:{files:[new File(['x'],'a.gif',{type:'image/gif'})]}});});
 expect(screen.getByRole('alert').textContent).toBe('Choose a JPG, PNG, WebP or HEIC photo.');
 expect(prepare).not.toHaveBeenCalled();
 prepare.mockResolvedValueOnce({width:1600,height:512,data:new Uint8ClampedArray(4)});
 await act(async()=>{fireEvent.change(screen.getByTestId('design-file'),{target:{files:[new File(['x'],'wide.jpg',{type:'image/jpeg'})]}});});
 expect(prepare).toHaveBeenLastCalledWith(expect.any(File),{maxBytes:25*mb,minShort:512});
 expect(screen.getByRole('alert').textContent).toBe('This photo is too wide or too tall (more than 3 to 1). Choose another photo.');
 prepare.mockRejectedValueOnce(new Error('small'));
 await act(async()=>{fireEvent.change(screen.getByTestId('design-file'),{target:{files:[new File(['x'],'tiny.jpg',{type:'image/jpeg'})]}});});
 expect(screen.getByRole('alert').textContent).toBe('This photo is too small. Its short side must be at least 512 pixels.');
 expect(screen.getAllByRole('listitem')).toHaveLength(3);
});
it('first use: photo needed, then the private code, then the redesign consent; only then ONE design with the chosen ids',async()=>{
 const ai=fakeAi();render(<RedesignView locale="en" ai={ai} prepare={prepare} preview={preview}/>);
 fireEvent.click(screen.getByRole('button',{name:'Make design'}));
 expect(screen.getByTestId('design-note').textContent).toBe('Choose a photo first.');
 await pickPhoto();
 fireEvent.click(screen.getByRole('radio',{name:'Bedroom'}));fireEvent.click(screen.getByRole('radio',{name:'Japandi'}));
 fireEvent.click(screen.getByRole('radio',{name:'Calm'}));fireEvent.click(screen.getByRole('radio',{name:'Sage & Cream'}));
 fireEvent.click(screen.getByRole('radio',{name:/^Balanced/}));
 expect(screen.queryByRole('textbox')).toBeNull(); // D96: the free note is gone; "My own style" is the only free text
 fireEvent.click(screen.getByRole('button',{name:'Make design'}));
 fireEvent.change(screen.getByLabelText('Private AI code'),{target:{value:'owner-code-2026'}});
 fireEvent.click(screen.getByRole('button',{name:'Use this code'}));
 const consent=screen.getByTestId('ai-consent');
 expect(consent.textContent).toContain('To make a design, GharPlan sends your photo, the choices you picked and any extra words you typed to OpenAI.');
 expect(ai.design).not.toHaveBeenCalled();
 await act(async()=>{fireEvent.click(within(consent).getByRole('button',{name:'I agree, continue'}));});
 expect(ai.design).toHaveBeenCalledTimes(1);
 expect(ai.design.mock.calls[0]![1]).toEqual({mode:'interior',space:'bedroom',style:'japandi',custom:'',mood:'calm',palette:'sage-cream',strictness:'balanced',elements:[],maintenance:null});
 await screen.findByTestId('design-result');
 expect(screen.getByRole('img',{name:'AI design: Japandi'}).getAttribute('src')).toMatch(/^blob:test-/);
 expect(screen.getByRole('slider',{name:'Before and after divider'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'Make another version'})).toBeTruthy();
});
it('result: slider or side by side, and a full screen view that Close or Escape leaves',async()=>{
 ready();render(<RedesignView locale="en" ai={fakeAi()} prepare={prepare} preview={preview}/>);await pickPhoto();
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Make design'}));});
 expect((screen.getByRole('radio',{name:'Slider'}) as HTMLInputElement).checked).toBe(true);
 fireEvent.click(screen.getByRole('radio',{name:'Side by side'}));
 const side=screen.getByTestId('design-side');
 expect(within(side).getByText('Before')).toBeTruthy();expect(within(side).getByText('After')).toBeTruthy();
 expect(screen.queryByRole('slider')).toBeNull();
 fireEvent.click(screen.getByRole('radio',{name:'Slider'}));
 fireEvent.click(screen.getByRole('button',{name:'Full screen'}));
 const dialog=screen.getByRole('dialog',{name:'Your design'});
 expect(within(dialog).getByRole('slider',{name:'Before and after divider'})).toBeTruthy();
 fireEvent.click(within(dialog).getByRole('button',{name:'Close full screen'}));
 expect(screen.queryByRole('dialog')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:'Full screen'}));
 fireEvent.keyDown(window,{key:'Escape'});
 expect(screen.queryByRole('dialog')).toBeNull();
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
it('save hands the shown version and the photo to the saver; a wrong file type shows the photo problem',async()=>{
 ready();const save=vi.fn(async()=>'requested' as const);
 render(<RedesignView locale="en" ai={fakeAi()} prepare={prepare} preview={preview} save={save} canShare={false}/>);await pickPhoto();
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Make design'}));});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Save image'}));});
 expect(save).toHaveBeenCalledWith(expect.any(Blob),photo,'GharPlan preview · approximate',false,'AI Redesign');
 expect(screen.getByTestId('design-note').textContent).toBe('Image download started. Check your Downloads.');
 expect(screen.queryByRole('button',{name:'Share image'})).toBeNull();
 await act(async()=>{fireEvent.change(screen.getByTestId('design-file'),{target:{files:[new File(['x'],'a.txt',{type:'text/plain'})]}});});
 expect(screen.getByRole('alert').textContent).toBe('Choose a JPG, PNG, WebP or HEIC photo.');
 expect(screen.getByRole('img',{name:'AI design: Modern'})).toBeTruthy(); // the old photo and design stay
});
it('Hindi: the steps and choices are in Hindi',()=>{
 render(<RedesignView locale="hi" ai={null} prepare={prepare} preview={preview}/>);
 expect(screen.getByRole('heading',{name:/फ़ोटो में क्या है\?/})).toBeTruthy();
 expect(screen.getByRole('radio',{name:'पूजा घर'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'डिज़ाइन बनाएँ'})).toBeTruthy();
});
