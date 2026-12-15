import fc from 'fast-check';
import {describe,expect,it} from 'vitest';
import {MAX_BYTES,QUALITY_LADDER,acceptedType,blurScore,darkScore,encodeUnderLimit,hasExifSegment,isBlurry,isDark,resizePlan,sha256Hex,shapeProblem} from './photos';
import type {Pixels} from '../visualizer/photo-prep';

// D101 HR07 Claude-authored builder checks. Expected values are worked out by hand from R4 (docs/plan/home-repair/02-requirements.md).
const grey=(w:number,h:number,value:(x:number,y:number)=>number):Pixels=>{
 const data=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const v=value(x,y),o=(y*w+x)*4;data[o]=data[o+1]=data[o+2]=v;data[o+3]=255;}
 return {width:w,height:h,data};
};
const blobOf=(size:number)=>new Blob([new Uint8Array(size)]);

describe('resizePlan: long edge at most 1568, same shape, never enlarged',()=>{
 it('4000 × 3000 → 1568 × 1176 and 3000 × 4000 → 1176 × 1568',()=>{
  expect(resizePlan(4000,3000)).toEqual({w:1568,h:1176});
  expect(resizePlan(3000,4000)).toEqual({w:1176,h:1568});
 });
 it('a smaller photo keeps its size, and the limit itself is not changed',()=>{
  expect(resizePlan(800,600)).toEqual({w:800,h:600});
  expect(resizePlan(1568,1568)).toEqual({w:1568,h:1568});
 });
 it('rejects sizes that are not positive numbers',()=>{
  expect(()=>resizePlan(0,100)).toThrow();expect(()=>resizePlan(100,Number.NaN)).toThrow();
 });
 it('property: the long edge never exceeds 1568 and the shape is kept within rounding',()=>{
  fc.assert(fc.property(fc.integer({min:1,max:12000}),fc.integer({min:1,max:12000}),(w,h)=>{
   const p=resizePlan(w,h);
   expect(Math.max(p.w,p.h)).toBeLessThanOrEqual(1568);
   expect(p.w).toBeLessThanOrEqual(w);expect(p.h).toBeLessThanOrEqual(h);
   // each side is rounded by at most 1 pixel (half a pixel, plus the rule that a side is never 0): |p.w·h − p.h·w| = |e1·h − e2·w| ≤ w + h
   expect(Math.abs(p.w*h-p.h*w)).toBeLessThanOrEqual(w+h);
  }));
 });
});

describe('quality ladder and the size limit',()=>{
 it('steps 0.85, 0.75, 0.65 and stops at the floor 0.6',()=>{expect([...QUALITY_LADDER]).toEqual([.85,.75,.65,.6]);});
 it('the limit is 900 KB',()=>{expect(MAX_BYTES).toBe(921600);});
 it('takes the first quality that fits',async()=>{
  const calls:number[]=[];
  const r=await encodeUnderLimit(1568,1176,async(_w,_h,q)=>{calls.push(q);return blobOf(Math.round(q*1000));},700);
  expect(calls).toEqual([.85,.75,.65]);
  expect(r).toMatchObject({w:1568,h:1176,quality:.65});
 });
 it('can end exactly at the floor 0.6',async()=>{
  const r=await encodeUnderLimit(1568,1176,async(_w,_h,q)=>blobOf(Math.round(q*1000)),600);
  expect(r.quality).toBe(.6);expect(r.w).toBe(1568);
 });
 it('shrinks the long edge when even 0.6 is too big (size grows with width)',async()=>{
  // size = q × 1000 × w / 1568. At full size and ×0.85 (w = 1333) the best, 0.6, gives 600 and 510 bytes, both over 500.
  // At ×0.72 (w = 1129, h = 847): 0.85 → 612, 0.75 → 540, 0.65 → 468 ≤ 500.
  const r=await encodeUnderLimit(1568,1176,async(w,_h,q)=>blobOf(Math.round(q*1000*w/1568)),500);
  expect(r).toMatchObject({w:1129,h:847,quality:.65});
 });
 it('gives up with "size" when nothing fits',async()=>{
  await expect(encodeUnderLimit(1568,1176,async()=>blobOf(10),1)).rejects.toThrow('size');
 });
});

describe('shape checks (R4: short side ≥ 320, aspect ≤ 4 : 1)',()=>{
 it('short side under 320 is "small"',()=>{expect(shapeProblem(319,1000)).toBe('small');expect(shapeProblem(1000,319)).toBe('small');});
 it('exactly 320 and exactly 4 : 1 are fine; just over 4 : 1 is "wide"',()=>{
  expect(shapeProblem(320,320)).toBeNull();
  expect(shapeProblem(320,1280)).toBeNull();expect(shapeProblem(2000,500)).toBeNull();
  expect(shapeProblem(320,1281)).toBe('wide');expect(shapeProblem(2000,480)).toBe('wide');
 });
 it('accepts JPEG, PNG, WebP and HEIC types, not GIF or PDF',()=>{
  for(const t of ['image/jpeg','image/png','image/webp','image/heic','image/heif','IMAGE/JPEG'])expect(acceptedType(t)).toBe(true);
  for(const t of ['image/gif','application/pdf','','text/plain','image/svg+xml'])expect(acceptedType(t)).toBe(false);
 });
});

describe('hint scores',()=>{
 it('dark score is the mean brightness: black 0, white 255, mid grey 128',()=>{
  expect(darkScore(grey(8,8,()=>0))).toBe(0);
  expect(darkScore(grey(8,8,()=>255))).toBeCloseTo(255,6);
  expect(darkScore(grey(8,8,()=>128))).toBeCloseTo(128,6);
  expect(isDark(grey(8,8,()=>10))).toBe(true);expect(isDark(grey(8,8,()=>200))).toBe(false);
 });
 it('blur score of a 1-pixel checkerboard is 1020² (every inner pixel differs from its 4 neighbours by 255)',()=>{
  const checker=grey(64,64,(x,y)=>(x+y)%2?255:0);
  expect(blurScore(checker)).toBeCloseTo(1020*1020,0);
  expect(isBlurry(checker)).toBe(false);
 });
 it('blur score of a flat picture and of a straight gradient is 0, so they are called blurry',()=>{
  expect(blurScore(grey(64,64,()=>90))).toBeCloseTo(0,6);
  expect(blurScore(grey(64,64,x=>x*3))).toBeCloseTo(0,6);
  expect(isBlurry(grey(64,64,()=>90))).toBe(true);
 });
 it('blur score of a sharp edge is larger than the same edge softened over 8 pixels',()=>{
  const sharp=grey(64,64,x=>x<32?0:255),soft=grey(64,64,x=>Math.max(0,Math.min(255,(x-28)*32)));
  expect(blurScore(sharp)).toBeGreaterThan(blurScore(soft));
 });
 it('property: scores stay in range and never throw, for any pixels',()=>{
  fc.assert(fc.property(fc.integer({min:1,max:40}),fc.integer({min:1,max:40}),fc.integer({min:0,max:2**31-1}),(w,h,seed)=>{
   let s=seed;const p=grey(w,h,()=>{s=(s*1103515245+12345)&0x7fffffff;return s&255;});
   const d=darkScore(p),b=blurScore(p);
   expect(d).toBeGreaterThanOrEqual(0);expect(d).toBeLessThanOrEqual(255.0001);
   expect(b).toBeGreaterThanOrEqual(-1e-6);expect(Number.isFinite(b)).toBe(true);
  }));
 });
});

describe('SHA-256 of the original bytes (duplicate check)',()=>{
 const text=(s:string)=>new TextEncoder().encode(s);
 it('matches the published test vectors for "abc" and the empty input',async()=>{
  expect(await sha256Hex(text('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  expect(await sha256Hex(new Uint8Array())).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
 });
});

describe('EXIF check on the bytes that would be sent',()=>{
 const seg=(marker:number,payload:number[])=>[0xFF,marker,(payload.length+2)>>8,(payload.length+2)&255,...payload];
 const ascii=(s:string)=>[...s].map(c=>c.charCodeAt(0));
 const jfif=seg(0xE0,[...ascii('JFIF'),0,1,1,0,0,1,0,1,0,0]);
 const exif=seg(0xE1,[...ascii('Exif'),0,0,0x4D,0x4D,0,0x2A,0,0,0,8,...ascii('GPS')]);
 const scan=[0xFF,0xDA,0,2,0xFF,0xD9];
 it('finds an APP1 "Exif" segment (a camera photo with GPS)',()=>{expect(hasExifSegment(new Uint8Array([0xFF,0xD8,...jfif,...exif,...scan]))).toBe(true);});
 it('finds it even when it is the first segment',()=>{expect(hasExifSegment(new Uint8Array([0xFF,0xD8,...exif,...scan]))).toBe(true);});
 it('is false for a plain JFIF file, a non-JPEG and short input',()=>{
  expect(hasExifSegment(new Uint8Array([0xFF,0xD8,...jfif,...scan]))).toBe(false);
  expect(hasExifSegment(new Uint8Array(ascii('PNG data')))).toBe(false);
  expect(hasExifSegment(new Uint8Array([0xFF,0xD8]))).toBe(false);expect(hasExifSegment(new Uint8Array())).toBe(false);
 });
 it('does not read past the start of the picture data',()=>{expect(hasExifSegment(new Uint8Array([0xFF,0xD8,...jfif,...scan,...exif]))).toBe(false);});
 it('property: never throws, whatever the bytes',()=>{
  fc.assert(fc.property(fc.uint8Array({maxLength:200}),bytes=>{expect(typeof hasExifSegment(bytes)).toBe('boolean');}));
  fc.assert(fc.property(fc.uint8Array({maxLength:200}),bytes=>{expect(typeof hasExifSegment(new Uint8Array([0xFF,0xD8,...bytes]))).toBe('boolean');}));
 });
});
