// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {RoomPhotoPanel} from './RoomPhotoPanel';
import {preparePhoto} from './photo-prep';

// D85 Claude-authored UI checks. jsdom has no canvas or modal dialogs: getContext answers null and showModal only
// sets `open` (as in recovery/ErrorBoundary.test.tsx); photo decoding is replaced because jsdom cannot decode images.
vi.mock('./photo-prep',async original=>({...await original<typeof import('./photo-prep')>(),preparePhoto:vi.fn()}));
beforeEach(()=>{
 HTMLDialogElement.prototype.showModal=function(){this.open=true;};HTMLDialogElement.prototype.close=function(){this.open=false;};
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
 vi.mocked(preparePhoto).mockResolvedValue({width:40,height:30,data:new Uint8ClampedArray(40*30*4).fill(128)});
});
afterEach(cleanup);
const choose=(file:File)=>fireEvent.change(document.querySelector('input.viz-file')!,{target:{files:[file]}});
const photo=()=>new File([new Uint8Array(64)],'room.jpg',{type:'image/jpeg'});

it('explains the tool, shows the preview-only note and refuses non-pictures and big files before opening anything',()=>{
 render(<RoomPhotoPanel locale="en"/>);
 expect(screen.getByText('Preview only — colours and sizes from one photo are approximate. Check a real sample before buying.')).toBeTruthy();
 expect(screen.getByRole('button',{name:'Choose room photo'})).toBeTruthy();
 choose(new File(['hello'],'notes.txt',{type:'text/plain'}));
 expect(screen.getByRole('alert').textContent).toBe('This file is not a picture. Choose a JPG or PNG photo.');
 choose(new File([new Uint8Array(15*1024*1024+1)],'huge.jpg',{type:'image/jpeg'}));
 expect(screen.getByRole('alert').textContent).toBe('This photo is too large. Choose a photo under 15 MB.');
 expect(screen.queryByRole('dialog')).toBeNull();expect(preparePhoto).not.toHaveBeenCalled();
});
it('a chosen photo opens the full-screen view; its keys never reach the editor and Close returns to the panel',async()=>{
 const editorKeys=vi.fn();window.addEventListener('keydown',editorKeys);
 try{
  render(<RoomPhotoPanel locale="en"/>);choose(photo());
  const view=await screen.findByRole('dialog',{name:'Room photo'});
  // D108: the view opens on step 1 (the area), one step on screen at a time.
  const next=await screen.findByRole('button',{name:'Next: choose the material'});
  expect(screen.getByRole('button',{name:'Area'}).getAttribute('aria-current')).toBe('step');
  expect(screen.queryByRole('button',{name:'Show result'})).toBeNull();
  expect((screen.getByRole('button',{name:'Result'}) as HTMLButtonElement).disabled).toBe(true);
  expect(view.textContent).toContain('Preview only — colours and sizes from one photo are approximate.');
  // Nothing chosen yet: Next asks what the area is first (D111) instead of moving on.
  fireEvent.click(next);
  expect(screen.getByRole('alert').textContent).toBe('First choose what this area is: wall, floor, ceiling…');
  expect(screen.getByRole('button',{name:'Area'}).getAttribute('aria-current')).toBe('step');
  // Ctrl+Z inside the view undoes area steps only; the editor's window shortcut (drawing Undo) never hears it.
  fireEvent.keyDown(next,{key:'z',ctrlKey:true});
  fireEvent.keyDown(view,{key:'Escape'});
  expect(editorKeys).not.toHaveBeenCalled();
  expect(screen.getByRole('button',{name:'Undo area change'}).hasAttribute('disabled')).toBe(true);
  // The material step can still be opened from its tab; Show result there asks for the area, with a way back.
  // D111: the material step opened from its tab without a surface says to choose it on step 1, with a way back.
  fireEvent.click(screen.getByRole('button',{name:'Material'}));
  expect(screen.queryByRole('button',{name:'Undo area change'})).toBeNull();
  expect(screen.getByTestId('viz-surface-first').textContent).toContain('First choose what this area is (wall, floor, ceiling…) on step 1.');
  expect(screen.queryByRole('button',{name:'Paint colour'})).toBeNull();
  expect(screen.queryByRole('button',{name:'Show result'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Choose what it is'}));
  expect(screen.getByRole('button',{name:'Area'}).getAttribute('aria-current')).toBe('step');
  // Step 1 asks what the area is.
  expect(screen.getByRole('group',{name:'What are you choosing?'})).toBeTruthy();
  // A floor suggests the 4 corners; a wall does not.
  fireEvent.click(screen.getByRole('button',{name:'Floor'}));
  expect(screen.getByTestId('viz-corner-tip').textContent).toContain('Floor: tap its 4 corners');
  fireEvent.click(screen.getByRole('button',{name:'Wall'}));
  expect(screen.queryByTestId('viz-corner-tip')).toBeNull();
  expect(screen.getByRole('button',{name:'Wall'}).getAttribute('aria-pressed')).toBe('true');
  // A wall starts on paint; the material step names the choice and can go back to change it.
  fireEvent.click(screen.getByRole('button',{name:'Material'}));
  expect(screen.getByTestId('viz-surface-chosen').textContent).toContain('Changing: Wall');
  expect(screen.getByRole('button',{name:'Paint colour'}).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:'Show result'}));
  expect(screen.getByRole('alert').textContent).toBe('Choose an area on the photo first.');
  fireEvent.click(screen.getByRole('button',{name:'Choose the area'}));
  expect(screen.getByRole('button',{name:'Area'}).getAttribute('aria-current')).toBe('step');
  fireEvent.click(screen.getByRole('button',{name:'Material'}));
  // A painting needs the four corners first; D106: a button goes straight to the corner tool (back in step 1).
  fireEvent.click(screen.getByRole('button',{name:'Painting / frame'}));
  expect(screen.getByText('A painting or frame needs its 4 corners on the photo first.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Tap the 4 corners now'}));
  expect(screen.getByRole('button',{name:'Area'}).getAttribute('aria-current')).toBe('step');
  expect(screen.getByRole('button',{name:'4 corners'}).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText('Tap corner 1 of 4.')).toBeTruthy();
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Close room photo'}));await Promise.resolve();});
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button',{name:'Choose room photo'})).toBeTruthy();
 }finally{window.removeEventListener('keydown',editorKeys);}
});
it('a photo that cannot be decoded closes the view and says why, in Hindi too',async()=>{
 vi.mocked(preparePhoto).mockRejectedValue(new Error('decode'));
 render(<RoomPhotoPanel locale="hi"/>);
 expect(screen.getByRole('button',{name:'कमरे की फ़ोटो चुनें'})).toBeTruthy();
 choose(photo());
 expect((await screen.findByRole('alert')).textContent).toBe('यह फ़ोटो नहीं खुल सकी। दूसरी JPG या PNG आज़माएँ।');
 expect(screen.queryByRole('dialog')).toBeNull();
});
