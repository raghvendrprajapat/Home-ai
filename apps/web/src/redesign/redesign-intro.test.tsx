// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import type {Pixels} from '../visualizer/photo-prep';
import {RedesignView} from './RedesignPage';
import {INTRO_KEY,introSeen,RedesignIntro,rememberIntro} from './RedesignIntro';

// Batch 4 Claude-authored builder checks for the first-run intro cards (MASTER §3.11: ≤ 3, skippable, first action Upload).
beforeEach(()=>{URL.createObjectURL=vi.fn(()=>'blob:x');URL.revokeObjectURL=vi.fn();});
afterEach(()=>{cleanup();localStorage.clear();});
const photo:Pixels={width:768,height:512,data:new Uint8ClampedArray(4)};
const io={prepare:vi.fn(async()=>photo),preview:vi.fn(async()=>new Blob(['p'])),thumb:vi.fn(async()=>new Blob(['t'])),decode:vi.fn(async()=>photo)};

it('three cards: Next walks through them; the count says where you are; the last one offers Choose a photo',()=>{
 const done=vi.fn(),choose=vi.fn();
 render(<RedesignIntro locale="en" onDone={done} onChoosePhoto={choose}/>);
 expect(screen.getByRole('heading',{name:'Start with one photo'})).toBeTruthy();
 expect(screen.getByTestId('design-intro-count').textContent).toBe('1 of 3');
 fireEvent.click(screen.getByRole('button',{name:'Next'}));
 expect(screen.getByRole('heading',{name:'Pick a style'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Next'}));
 expect(screen.getByRole('heading',{name:'Compare and keep'})).toBeTruthy();
 expect(screen.getByTestId('design-intro-count').textContent).toBe('3 of 3');
 expect(screen.getByText(/the photo is sent only when you tap Make design/)).toBeTruthy();
 expect(screen.queryByRole('button',{name:'Next'})).toBeNull();
 expect(introSeen()).toBe(false);
 fireEvent.click(screen.getByRole('button',{name:'Choose a photo'}));
 expect(choose).toHaveBeenCalledOnce();expect(done).toHaveBeenCalledOnce();expect(introSeen()).toBe(true);
});
it('Skip on the first card ends it and is remembered',()=>{
 const done=vi.fn();render(<RedesignIntro locale="en" onDone={done} onChoosePhoto={()=>{}}/>);
 fireEvent.click(screen.getByRole('button',{name:'Skip'}));
 expect(done).toHaveBeenCalledOnce();expect(localStorage.getItem(INTRO_KEY)).toBe('1');
});
it('Hindi texts',()=>{
 render(<RedesignIntro locale="hi" onDone={()=>{}} onChoosePhoto={()=>{}}/>);
 expect(screen.getByRole('heading',{name:'एक फ़ोटो से शुरू करें'})).toBeTruthy();
 expect(screen.getByTestId('design-intro-count').textContent).toBe('3 में से 1');
 expect(screen.getByRole('button',{name:'छोड़ें'})).toBeTruthy();
});
it('storage that fails never breaks the page: not seen, and remembering does nothing',()=>{
 const broken={getItem:()=>{throw new Error('blocked');},setItem:()=>{throw new Error('blocked');}};
 expect(introSeen(broken)).toBe(false);expect(()=>rememberIntro(broken)).not.toThrow();
});
it('the new-design screen shows the intro once; after Skip it stays away; an opened design never shows it',()=>{
 const first=render(<RedesignView locale="en" ai={null} {...io}/>);
 expect(screen.getByTestId('design-intro')).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'Skip'}));
 expect(screen.queryByTestId('design-intro')).toBeNull();
 first.unmount();
 render(<RedesignView locale="en" ai={null} {...io}/>);
 expect(screen.queryByTestId('design-intro')).toBeNull();
 cleanup();localStorage.clear();
 render(<RedesignView locale="en" ai={null} projectId="p1" {...io}/>);
 expect(screen.queryByTestId('design-intro')).toBeNull();
});
it('Choose a photo on the last card opens the photo picker; choosing a photo hides the intro for good',async()=>{
 render(<RedesignView locale="en" ai={null} {...io}/>);
 const picker=screen.getByTestId('design-file') as HTMLInputElement,click=vi.spyOn(picker,'click');
 fireEvent.click(screen.getByRole('button',{name:'Next'}));fireEvent.click(screen.getByRole('button',{name:'Next'}));
 fireEvent.click(screen.getByRole('button',{name:'Choose a photo'}));
 expect(click).toHaveBeenCalledOnce();
 expect(screen.queryByTestId('design-intro')).toBeNull();
 cleanup();localStorage.clear();
 render(<RedesignView locale="en" ai={null} {...io}/>);
 await act(async()=>{fireEvent.change(screen.getByTestId('design-file'),{target:{files:[new File([new Uint8Array(8)],'room.jpg',{type:'image/jpeg'})]}});});
 await screen.findByRole('img',{name:'Your photo'});
 expect(screen.queryByTestId('design-intro')).toBeNull();
 expect(introSeen()).toBe(true); // a chosen photo counts as having seen the intro
});
