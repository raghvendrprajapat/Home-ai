// @vitest-environment jsdom
import {useState} from 'react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {PhotosStep} from './PhotosStep';
import {PhotoError} from './photo-pipeline';
import type {PreparedPhoto} from './photo-pipeline';
import type {Locale} from '../i18n/messages';

// D101 HR07 Claude-authored builder checks for the Photos step. Preparing a photo needs a real browser canvas, so these
// tests give the step a stand-in `prepare`; the real pipeline is checked in tests/e2e-start/repair.spec.ts.
const revoke=vi.fn();
beforeEach(()=>{revoke.mockClear();URL.revokeObjectURL=revoke;});
afterEach(cleanup);

const photo=(name:string,over:Partial<PreparedPhoto>={}):PreparedPhoto=>({id:name,name,blob:new Blob(),url:`blob:${name}`,width:800,height:600,hints:[],hash:name,...over});
const file=(name:string)=>new File([new Uint8Array([1])],name,{type:'image/jpeg'});
function Harness({prepare,locale='en'}:{prepare:(f:File)=>Promise<PreparedPhoto>;locale?:Locale}){
 const [photos,setPhotos]=useState<readonly PreparedPhoto[]>([]);
 return <PhotosStep locale={locale} photos={photos} onChange={setPhotos} prepare={prepare}/>;
}
const choose=(files:File[])=>fireEvent.change(screen.getByTestId('repair-photo-choose'),{target:{files}});
const names=()=>screen.queryAllByTestId('repair-photo-thumb').map(li=>within(li).getByRole('img').getAttribute('alt'));
const urls=()=>screen.queryAllByTestId('repair-photo-thumb').map(li=>within(li).getByRole('img').getAttribute('src'));

describe('Photos step',()=>{
 it('two chosen photos give two thumbnails and "2 of 3 photos"',async()=>{
  render(<Harness prepare={async f=>photo(f.name)}/>);
  expect(screen.getByText('No photos yet.')).toBeTruthy();
  choose([file('a.jpg'),file('b.jpg')]);
  await waitFor(()=>expect(names()).toEqual(['Photo 1','Photo 2']));
  expect(screen.getByTestId('repair-photo-count').textContent).toBe('2 of 3 photos');
 });
 it('four chosen photos keep the first three and say so',async()=>{
  const prepare=vi.fn(async(f:File)=>photo(f.name));
  render(<Harness prepare={prepare}/>);
  choose([file('1.jpg'),file('2.jpg'),file('3.jpg'),file('4.jpg')]);
  await waitFor(()=>expect(names()).toHaveLength(3));
  expect(urls()).toEqual(['blob:1.jpg','blob:2.jpg','blob:3.jpg']);
  expect(prepare).toHaveBeenCalledTimes(3);
  expect(screen.getByTestId('repair-photo-too-many').textContent).toBe('Only 3 photos are kept. The extra photos were left out.');
  expect((screen.getByTestId('repair-photo-choose-button') as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByTestId('repair-photo-camera-button') as HTMLButtonElement).disabled).toBe(true);
 });
 it('a photo that fails shows its own message and the other photos stay',async()=>{
  render(<Harness prepare={async f=>{if(f.name==='tiny.jpg')throw new PhotoError('small');return photo(f.name);}}/>);
  choose([file('ok.jpg'),file('tiny.jpg'),file('also.jpg')]);
  await waitFor(()=>expect(names()).toEqual(['Photo 1','Photo 2']));
  expect(urls()).toEqual(['blob:ok.jpg','blob:also.jpg']);
  const errors=screen.getByTestId('repair-photo-errors');
  expect(errors.textContent).toBe('tiny.jpg This photo is too small. Its short side must be at least 320 pixels.');
 });
 it('each problem has its own message, and an unknown failure is "could not be opened"',async()=>{
  const problems:Record<string,PhotoError|Error>={'t.jpg':new PhotoError('type'),'s.jpg':new PhotoError('size'),'w.jpg':new PhotoError('wide'),'d.jpg':new PhotoError('decode'),'x.jpg':new Error('boom')};
  render(<Harness prepare={async f=>{throw problems[f.name]!;}}/>);
  choose([file('t.jpg'),file('s.jpg'),file('w.jpg')]);
  await waitFor(()=>expect(screen.getByTestId('repair-photo-errors').querySelectorAll('li')).toHaveLength(3));
  const text=screen.getByTestId('repair-photo-errors').textContent!;
  expect(text).toContain('Choose a JPEG, PNG or WebP photo.');expect(text).toContain('too large');expect(text).toContain('too wide or too tall');
  choose([file('d.jpg'),file('x.jpg')]);
  await waitFor(()=>expect(screen.getByTestId('repair-photo-errors').querySelectorAll('li')).toHaveLength(2));
  expect(screen.getByTestId('repair-photo-errors').textContent).toBe('d.jpg This photo could not be opened. Choose a JPEG photo.x.jpg This photo could not be opened. Choose a JPEG photo.');
  expect(names()).toEqual([]);
 });
 it('a cancelled picker changes nothing',async()=>{
  const prepare=vi.fn(async(f:File)=>photo(f.name));
  render(<Harness prepare={prepare}/>);
  choose([file('a.jpg')]);await waitFor(()=>expect(names()).toHaveLength(1));
  choose([]);
  expect(names()).toEqual(['Photo 1']);expect(prepare).toHaveBeenCalledOnce();
  expect(screen.queryByTestId('repair-photo-errors')).toBeNull();
 });
 it('remove, move earlier and move later have names with the photo number, and work',async()=>{
  render(<Harness prepare={async f=>photo(f.name)}/>);
  choose([file('a.jpg'),file('b.jpg'),file('c.jpg')]);await waitFor(()=>expect(names()).toHaveLength(3));
  expect((screen.getByRole('button',{name:'Move photo 1 earlier'}) as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByRole('button',{name:'Move photo 3 later'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Move photo 1 later'}));
  expect(urls()).toEqual(['blob:b.jpg','blob:a.jpg','blob:c.jpg']);
  fireEvent.click(screen.getByRole('button',{name:'Move photo 3 earlier'}));
  expect(urls()).toEqual(['blob:b.jpg','blob:c.jpg','blob:a.jpg']);
  fireEvent.click(screen.getByRole('button',{name:'Remove photo 2'}));
  expect(urls()).toEqual(['blob:b.jpg','blob:a.jpg']);
  expect(revoke).toHaveBeenCalledWith('blob:c.jpg');
  expect(screen.getByTestId('repair-photo-count').textContent).toBe('2 of 3 photos');
  // room for one more again
  expect((screen.getByTestId('repair-photo-choose-button') as HTMLButtonElement).disabled).toBe(false);
 });
 it('hints are shown, never block, and "same file" appears on both photos',async()=>{
  render(<Harness prepare={async f=>f.name==='blur.jpg'?photo(f.name,{hints:['blurry','dark']}):photo(f.name,{hash:'same'})}/>);
  choose([file('blur.jpg'),file('s1.jpg'),file('s2.jpg')]);await waitFor(()=>expect(names()).toHaveLength(3));
  const items=screen.getAllByTestId('repair-photo-thumb');
  expect(within(items[0]!).getByText('This photo looks blurry. A sharper photo gives a better check.')).toBeTruthy();
  expect(within(items[0]!).getByText('This photo looks dark. Try daylight or a torch.')).toBeTruthy();
  expect(within(items[0]!).queryByText('Two photos are the same file.')).toBeNull();
  expect(within(items[1]!).getByText('Two photos are the same file.')).toBeTruthy();
  expect(within(items[2]!).getByText('Two photos are the same file.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Remove photo 3'}));
  expect(screen.queryByText('Two photos are the same file.')).toBeNull();
 });
 it('the camera button opens the camera, the gallery button allows several photos and has no capture',()=>{
  render(<Harness prepare={async f=>photo(f.name)}/>);
  const camera=screen.getByTestId('repair-photo-camera'),gallery=screen.getByTestId('repair-photo-choose');
  expect(camera.getAttribute('capture')).toBe('environment');
  expect(gallery.hasAttribute('capture')).toBe(false);expect(gallery.hasAttribute('multiple')).toBe(true);
  expect(gallery.getAttribute('accept')).toBe('image/jpeg,image/png,image/webp,image/heic,image/heif');
  expect(screen.getByRole('button',{name:'Take photo'})).toBeTruthy();expect(screen.getByRole('button',{name:'Choose photos'})).toBeTruthy();
 });
 it('the count is announced politely, and everything is in Hindi when asked',async()=>{
  render(<Harness locale="hi" prepare={async f=>photo(f.name)}/>);
  expect(screen.getByTestId('repair-photo-count').getAttribute('aria-live')).toBe('polite');
  expect(screen.getByRole('button',{name:'फ़ोटो लें'})).toBeTruthy();expect(screen.getByRole('button',{name:'फ़ोटो चुनें'})).toBeTruthy();
  choose([file('a.jpg')]);await waitFor(()=>expect(names()).toEqual(['फ़ोटो 1']));
  expect(screen.getByTestId('repair-photo-count').textContent).toBe('3 में से 1 फ़ोटो');
  expect(screen.getByRole('button',{name:'फ़ोटो 1 हटाएँ'})).toBeTruthy();
 });
 it('sends nothing anywhere',async()=>{
  const fetchSpy=vi.spyOn(globalThis,'fetch');
  render(<Harness prepare={async f=>photo(f.name)}/>);
  choose([file('a.jpg')]);await waitFor(()=>expect(names()).toHaveLength(1));
  expect(fetchSpy).not.toHaveBeenCalled();
 });
});
