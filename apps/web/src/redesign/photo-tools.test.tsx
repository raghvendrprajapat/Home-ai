// @vitest-environment jsdom
import fc from 'fast-check';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import type {Pixels} from '../visualizer/photo-prep';
import {cleanRect,cropFits,cropPixels,rotatePixels} from './PhotoTools';
import {RedesignView} from './RedesignPage';
import type {RedesignAi} from './redesign-client';

// D100 Claude-authored checks for turning and cropping the photo before the first design. Expected values by hand.
/** A w × h picture whose red channel is the pixel index (mod 256) and green the row, so every pixel is traceable. */
const traced=(w:number,h:number):Pixels=>{const data=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++){data[i*4]=i%256;data[i*4+1]=Math.floor(i/w);data[i*4+3]=255;}return {width:w,height:h,data};};
const px=(p:Pixels,x:number,y:number)=>[...p.data.subarray((y*p.width+x)*4,(y*p.width+x)*4+4)];

it('a quarter turn right moves the top-left pixel to the top-right; left moves it to the bottom-left',()=>{
 const p=traced(3,2); // red: 0 1 2 / 3 4 5
 const right=rotatePixels(p,1),left=rotatePixels(p,-1);
 expect([right.width,right.height,left.width,left.height]).toEqual([2,3,2,3]);
 // Right (clockwise) of [[0,1,2],[3,4,5]] is [[3,0],[4,1],[5,2]]; left is [[2,5],[1,4],[0,3]].
 expect([0,1,2,3,4,5].map(i=>right.data[i*4])).toEqual([3,0,4,1,5,2]);
 expect([0,1,2,3,4,5].map(i=>left.data[i*4])).toEqual([2,5,1,4,0,3]);
});
it('property: right then left, or four turns, give back the same picture',()=>{
 fc.assert(fc.property(fc.integer({min:1,max:9}),fc.integer({min:1,max:9}),(w,h)=>{
  const p=traced(w,h);
  expect(rotatePixels(rotatePixels(p,1),-1)).toEqual(p);
  expect(rotatePixels(rotatePixels(rotatePixels(rotatePixels(p,-1),-1),-1),-1)).toEqual(p);
 }));
});
it('crop keeps exactly the chosen rectangle; rectangles are cleaned to whole pixels inside the photo',()=>{
 const p=traced(5,4),c=cropPixels(p,{x0:1,y0:2,x1:4,y1:4});
 expect([c.width,c.height]).toEqual([3,2]);
 expect(px(c,0,0)).toEqual(px(p,1,2));expect(px(c,2,1)).toEqual(px(p,3,3));
 expect(cleanRect({x0:4.6,y0:-3,x1:0.4,y1:2.2},5,4)).toEqual({x0:0,y0:0,x1:5,y1:2});
 expect(cleanRect({x0:2,y0:1,x1:2.2,y1:3},5,4)).toBeNull();
 // The photo rules: short side ≥ 512 px and at most 3 : 1.
 expect(cropFits({x0:0,y0:0,x1:768,y1:512})).toBe(true);
 expect(cropFits({x0:0,y0:0,x1:768,y1:511})).toBe(false);
 expect(cropFits({x0:0,y0:0,x1:1537,y1:512})).toBe(false);
});

// The page: drop, turn and crop before the first design.
let urls=0;
beforeEach(()=>{
 urls=0;URL.createObjectURL=vi.fn(()=>`blob:test-${++urls}`);URL.revokeObjectURL=vi.fn();Element.prototype.scrollIntoView=vi.fn();
 HTMLElement.prototype.getBoundingClientRect=function(){return {left:0,top:0,width:1536,height:1024,right:1536,bottom:1024,x:0,y:0,toJSON:()=>({})};};
});
afterEach(()=>{cleanup();localStorage.clear();});
const page=()=>{
 const big:Pixels={width:1536,height:1024,data:new Uint8ClampedArray(1536*1024*4)};
 const preview=vi.fn<(p:Pixels)=>Promise<Blob>>(async()=>new Blob(['p'],{type:'image/jpeg'}));
 const io={prepare:vi.fn(async()=>big),preview,thumb:vi.fn(async()=>new Blob(['t'])),decode:vi.fn(async()=>big)};
 const ai={design:vi.fn<RedesignAi['design']>(async()=>new Blob(['r'],{type:'image/jpeg'})),edit:vi.fn<RedesignAi['edit']>(async()=>new Blob(['e'],{type:'image/jpeg'}))};
 render(<RedesignView locale="en" ai={ai} {...io}/>);
 return {preview,ai,prepare:io.prepare};
};
const lastSize=(preview:ReturnType<typeof page>['preview'])=>{const p=preview.mock.calls.at(-1)![0];return [p.width,p.height];};

it('a photo dropped on step 1 is opened like a chosen one; a wrong type is refused the same way',async()=>{
 const {prepare}=page(),step=screen.getByTestId('design-photo-step');
 await act(async()=>{fireEvent.drop(step,{dataTransfer:{files:[new File(['x'],'a.gif',{type:'image/gif'})],types:['Files']}});});
 expect(screen.getByRole('alert').textContent).toBe('Choose a JPG, PNG, WebP or HEIC photo.');
 await act(async()=>{fireEvent.drop(step,{dataTransfer:{files:[new File([new Uint8Array(8)],'room.jpg',{type:'image/jpeg'})],types:['Files']}});});
 expect(prepare).toHaveBeenCalledTimes(1);
 expect(screen.getByRole('img',{name:'Your photo'})).toBeTruthy();
});
it('turn and crop change the photo that is sent; after the first design they are gone',async()=>{
 ready();const {preview,ai}=page();
 await act(async()=>{fireEvent.change(screen.getByTestId('design-file'),{target:{files:[new File([new Uint8Array(8)],'room.jpg',{type:'image/jpeg'})]}});});
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Turn right'}));});
 expect(lastSize(preview)).toEqual([1024,1536]);
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Turn left'}));});
 expect(lastSize(preview)).toEqual([1536,1024]);
 fireEvent.click(screen.getByRole('button',{name:'Crop'}));
 const area=screen.getByTestId('design-crop-area');
 expect(screen.getByTestId('design-crop-note').textContent).toBe('Nothing chosen yet.');
 // 600 × 400 is below the 512 px short side: refused.
 fireEvent.pointerDown(area,{pointerId:1,clientX:0,clientY:0});fireEvent.pointerUp(area,{pointerId:1,clientX:600,clientY:400});
 expect(screen.getByTestId('design-crop-note').textContent).toBe('Keep a bigger part: the short side must stay at least 512 pixels and the shape at most 3 to 1.');
 expect((screen.getByRole('button',{name:'Use this part'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.pointerDown(area,{pointerId:2,clientX:100,clientY:200});fireEvent.pointerUp(area,{pointerId:2,clientX:1300,clientY:1000});
 expect(screen.getByTestId('design-crop-note').textContent).toBe('Keeps 1200 × 800 pixels.');
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Use this part'}));});
 expect(lastSize(preview)).toEqual([1200,800]);
 await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'Make design'}));});
 expect(ai.design.mock.calls[0]![0]).toMatchObject({width:1200,height:800});
 expect(screen.queryByRole('button',{name:'Crop'})).toBeNull();
 expect(screen.queryByRole('button',{name:'Turn left'})).toBeNull();
});
const ready=()=>{localStorage.setItem('gharplan.roomAi.testCode','owner-code-2026');localStorage.setItem('gharplan.roomAi.testConsent.v1','2026-12-07T00:00:00.000Z');};
