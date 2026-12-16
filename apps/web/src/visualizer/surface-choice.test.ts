import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import {TARGETS} from './layers';
import {ASSUMED_WIDTH_FT,DEFAULT_TILE_FT,FT_MM,parseFeet,repeatPx,sizeWords,SURFACE_MODE,TILE_WIDTHS_FT} from './surface-choice';
import {MAX_PATTERN_PX,MIN_PATTERN_PX} from './surface-engine';

// D111 builder tests (Claude). Expected values are worked out by hand, not taken from the code.
describe('surface choice: real tile size on the photo',()=>{
 it('a 10 ft floor 600 px wide with 2 ft tiles: 600 × 609.6 / 3048 = 120 px per tile',()=>{
  expect(repeatPx(600,10*FT_MM,2*FT_MM)).toEqual({px:120,clamped:false});
 });
 it('a 600 mm finish on a 12 ft wall 900 px wide: 900 × 600 / 3657.6 ≈ 147.64 px',()=>{
  expect(repeatPx(900,12*FT_MM,600)!.px).toBeCloseTo(147.637795,5);
 });
 it('the same area with wall tiles (1 ft) is half the floor tile size (2 ft): the surface changes the picture',()=>{
  const floor=repeatPx(600,ASSUMED_WIDTH_FT.floor*FT_MM,DEFAULT_TILE_FT.floor*FT_MM)!,wall=repeatPx(600,ASSUMED_WIDTH_FT.wall*FT_MM,DEFAULT_TILE_FT.wall*FT_MM)!;
  expect([floor.px,wall.px]).toEqual([120,60]);
 });
 it('sizes the engine cannot draw are clamped and say so; missing or bad sizes give null',()=>{
  expect(repeatPx(10,100*FT_MM,1*FT_MM)).toEqual({px:MIN_PATTERN_PX,clamped:true});// 0.1 px → 8
  expect(repeatPx(4000,1*FT_MM,4*FT_MM)).toEqual({px:MAX_PATTERN_PX,clamped:true});// 16000 px → 2048
  for(const [a,b,c] of [[0,1,1],[1,0,1],[1,1,0],[-5,1,1],[Number.NaN,1,1],[1,Number.POSITIVE_INFINITY,1]])expect(repeatPx(a!,b!,c!)).toBeNull();
 });
 it('property: inside the limits the size is proportional to the repeat and inversely to the area width',()=>{
  fc.assert(fc.property(fc.integer({min:50,max:4000}),fc.integer({min:300,max:30000}),fc.integer({min:100,max:3000}),(basis,area,repeat)=>{
   const one=repeatPx(basis,area,repeat)!,two=repeatPx(basis,area,repeat*2)!,wide=repeatPx(basis,area*2,repeat)!;
   expect(one.px).toBeGreaterThanOrEqual(MIN_PATTERN_PX);expect(one.px).toBeLessThanOrEqual(MAX_PATTERN_PX);
   if(!one.clamped&&!two.clamped)expect(two.px).toBeCloseTo(one.px*2,6);
   if(!one.clamped&&!wide.clamped)expect(wide.px).toBeCloseTo(one.px/2,6);
  }));
 });
 it('typed widths: feet with up to 2 decimals (point or comma), above 0 and at most 200',()=>{
  expect(['10','12.5','7,25',' 3 ','200'].map(parseFeet)).toEqual([10,12.5,7.25,3,200]);
  for(const bad of ['','0','201','-3','abc','1e2','12.345','1/2','10 ft'])expect(parseFeet(bad)).toBeNull();
 });
 it('size words: 609.6 mm is "2" ft and 610 mm; 457.2 mm is "1.5" ft; 1500 mm is "4.9" ft',()=>{
  expect([sizeWords(609.6),sizeWords(457.2),sizeWords(1500)]).toEqual([{ft:'2',mm:610},{ft:'1.5',mm:457},{ft:'4.9',mm:1500}]);
 });
 it('every surface has a starting material type, an assumed width and a starting tile width from the list',()=>{
  for(const target of TARGETS){
   expect(['paint','pattern','picture']).toContain(SURFACE_MODE[target]);
   expect(ASSUMED_WIDTH_FT[target]).toBeGreaterThan(0);
   expect(TILE_WIDTHS_FT).toContain(DEFAULT_TILE_FT[target]);
  }
  expect([SURFACE_MODE.wall,SURFACE_MODE.floor,DEFAULT_TILE_FT.floor,DEFAULT_TILE_FT.wall]).toEqual(['paint','pattern',2,1]);
 });
});
