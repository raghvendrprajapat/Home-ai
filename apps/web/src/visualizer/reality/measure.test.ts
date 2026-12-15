import {describe,expect,it} from 'vitest';
import fc from 'fast-check';
import {areaOf,changeArea,EMPTY_ROOM,EMPTY_SIZE,fits,fromFeetInches,fromMetres,isChangeSize,isLengthOrNull,isRoom,MAX_MM,sqFt,sqM,toFeetInches,toMetres} from './measure';
import type {ChangeSize,Length,Room} from './measure';

// D109 builder tests (Claude-authored): lengths in whole millimetres, areas by hand (1 ft = 304.8 mm, 1 in = 25.4 mm).
const cust=(mm:number):Length=>({mm,source:'customer'});
const pro=(mm:number):Length=>({mm,source:'professional'});
const room=(length:Length|null,width:Length|null,height:Length|null):Room=>({length,width,height});
const size=(over:Partial<ChangeSize>):ChangeSize=>({...EMPTY_SIZE,...over});

describe('D109 length conversion',()=>{
 it('converts feet and inches to whole millimetres',()=>{
  expect(fromFeetInches(10,0)).toBe(3048);
  expect(fromFeetInches(0,1)).toBe(25);           // 25.4 → 25
  expect(fromFeetInches(1,0)).toBe(305);          // 304.8 → 305
  expect(fromFeetInches(8,6)).toBe(2591);         // 2438.4 + 152.4 = 2590.8
  expect(fromFeetInches(12,0)).toBe(3658);        // 3657.6
  expect(fromFeetInches(98,5)).toBe(29997);       // 29870.4 + 127 = 29997.4, just under 30 m
 });
 it('refuses unusable lengths',()=>{
  expect(fromFeetInches(0,0)).toBeNull();
  expect(fromFeetInches(-1,0)).toBeNull();
  expect(fromFeetInches(1,-1)).toBeNull();
  expect(fromFeetInches(5,12)).toBeNull();
  expect(fromFeetInches(98,6)).toBeNull();        // 30022.8 mm > 30 m
  expect(fromFeetInches(1000,0)).toBeNull();
  expect(fromFeetInches(Number.NaN,0)).toBeNull();
  expect(fromFeetInches(1,Number.POSITIVE_INFINITY)).toBeNull();
 });
 it('converts metres to millimetres and back',()=>{
  expect(fromMetres(3)).toBe(3000);
  expect(fromMetres(2.7)).toBe(2700);
  expect(fromMetres(30)).toBe(30000);
  expect(fromMetres(30.001)).toBeNull();
  expect(fromMetres(0)).toBeNull();
  expect(fromMetres(-2)).toBeNull();
  expect(fromMetres(0.0004)).toBeNull();          // rounds to 0 mm
  expect(fromMetres(Number.NaN)).toBeNull();
  expect(toMetres(2591)).toBe(2.591);
  expect(MAX_MM).toBe(30000);
 });
 it('shows millimetres as feet and whole inches, rounding 11.6 in up to the next foot',()=>{
  expect(toFeetInches(3048)).toEqual({feet:10,inches:0});
  expect(toFeetInches(2591)).toEqual({feet:8,inches:6});
  expect(toFeetInches(3040)).toEqual({feet:10,inches:0});  // 119.69 in → 120 in
  expect(toFeetInches(300)).toEqual({feet:1,inches:0});   // 11.81 in → 1 ft 0 in
  expect(toFeetInches(25)).toEqual({feet:0,inches:1});
 });
 it('feet-inch → mm → feet-inch is exact for whole inches (property)',()=>{
  fc.assert(fc.property(fc.integer({min:0,max:98}),fc.integer({min:0,max:11}),(feet,inches)=>{
   const mm=fromFeetInches(feet,inches);
   if(feet===0&&inches===0)return mm===null;
   if(feet*304.8+inches*25.4>30000)return mm===null;
   if(mm===null)return false;
   const back=toFeetInches(mm);
   return Math.abs(mm-(feet*304.8+inches*25.4))<=0.5&&back.feet===feet&&back.inches===inches;
  }));
 });
 it('mm → feet-inch stays within half an inch and fractional inches round-trip within half an inch (property)',()=>{
  fc.assert(fc.property(fc.integer({min:1,max:30000}),mm=>{
   const {feet,inches}=toFeetInches(mm);
   return Number.isInteger(feet)&&Number.isInteger(inches)&&inches>=0&&inches<12&&Math.abs(feet*304.8+inches*25.4-mm)<=12.7+1e-9;
  }));
  fc.assert(fc.property(fc.integer({min:0,max:97}),fc.double({min:0,max:11.99,noNaN:true}),(feet,inches)=>{
   const mm=fromFeetInches(feet,inches);
   if(mm===null)return feet===0&&inches<0.02;
   const back=toFeetInches(mm);
   return Math.abs((back.feet*12+back.inches)-(feet*12+inches))<=0.5+0.02;
  }));
 });
 it('metres convert within half a millimetre (property)',()=>{
  fc.assert(fc.property(fc.double({min:0.001,max:30,noNaN:true}),m=>{
   const mm=fromMetres(m);
   return mm!==null&&Number.isInteger(mm)&&mm>=1&&mm<=30000&&Math.abs(mm-m*1000)<=0.5;
  }));
 });
});

describe('D109 areas',()=>{
 it('converts areas to square feet and square metres',()=>{
  expect(sqFt(304.8*304.8)).toBeCloseTo(1,12);
  expect(sqFt(3657.6*3048)).toBeCloseTo(120,9);          // 12 ft × 10 ft
  expect(sqFt(3658*3048)).toBeCloseTo(120,1);            // the same room in whole mm
  expect(sqM(1e6)).toBe(1);
  expect(sqM(8.1e6-1.89e6)).toBeCloseTo(6.21,12);
 });
 it('floor and ceiling area is length × width of the room',()=>{
  const r=room(cust(3658),cust(3048),null);
  expect(changeArea('floor-area',r,EMPTY_SIZE)).toEqual({kind:'area',mm2:11_149_584,source:'customer'});
  expect(changeArea('ceiling-area',r,EMPTY_SIZE)).toEqual({kind:'area',mm2:11_149_584,source:'customer'});
  expect(changeArea('floor-area',room(pro(3000),pro(4000),null),EMPTY_SIZE)).toEqual({kind:'area',mm2:12e6,source:'professional'});
  expect(changeArea('floor-area',room(pro(3000),cust(4000),null),EMPTY_SIZE)).toEqual({kind:'area',mm2:12e6,source:'customer'});
 });
 it('wall area is wall width × room height minus doors and windows',()=>{
  const r=room(null,null,cust(2700));
  expect(changeArea('wall-area',r,size({width:cust(3000),openings:[{width:900,height:2100}]}))).toEqual({kind:'area',mm2:8.1e6-1.89e6,source:'customer'});
  expect(changeArea('wall-area',r,size({width:cust(3000),openings:[{width:900,height:2100},{width:1200,height:1200}]}))).toEqual({kind:'area',mm2:4_770_000,source:'customer'});
  expect(changeArea('wall-area',room(null,null,pro(2700)),size({width:pro(3000)}))).toEqual({kind:'area',mm2:8.1e6,source:'professional'});
  // Openings bigger than the wall: never a negative area.
  expect(changeArea('wall-area',r,size({width:cust(1000),openings:[{width:2000,height:2000}]}))).toEqual({kind:'area',mm2:0,source:'customer'});
 });
 it('front area is front width × front height',()=>{
  expect(changeArea('front-area',EMPTY_ROOM,size({width:cust(1800),height:pro(2100)}))).toEqual({kind:'area',mm2:3_780_000,source:'customer'});
 });
 it('says exactly what is still missing, and never guesses',()=>{
  expect(changeArea('floor-area',EMPTY_ROOM,EMPTY_SIZE)).toEqual({kind:'missing',need:['room-length','room-width']});
  expect(changeArea('ceiling-area',room(cust(3000),null,null),EMPTY_SIZE)).toEqual({kind:'missing',need:['room-width']});
  expect(changeArea('wall-area',EMPTY_ROOM,EMPTY_SIZE)).toEqual({kind:'missing',need:['width','room-height']});
  expect(changeArea('wall-area',room(null,null,cust(2700)),EMPTY_SIZE)).toEqual({kind:'missing',need:['width']});
  expect(changeArea('front-area',EMPTY_ROOM,size({width:cust(900)}))).toEqual({kind:'missing',need:['height']});
  expect(changeArea('item-size',EMPTY_ROOM,EMPTY_SIZE)).toEqual({kind:'none'});
  expect(changeArea('none',room(cust(1),cust(1),cust(1)),EMPTY_SIZE)).toEqual({kind:'none'});
 });
 it('areaOf uses the rule table and treats no sizes as empty',()=>{
  const r=room(cust(3000),cust(4000),cust(2700));
  expect(areaOf({kind:'paint',target:'wall'},r,undefined)).toEqual({kind:'missing',need:['width']});
  expect(areaOf({kind:'paint',target:'wall'},r,size({width:cust(5000)}))).toEqual({kind:'area',mm2:13.5e6,source:'customer'});
  expect(areaOf({kind:'floor-tiles',target:'floor'},r,undefined)).toEqual({kind:'area',mm2:12e6,source:'customer'});
  expect(areaOf({kind:'ceiling',target:'ceiling'},r,undefined)).toEqual({kind:'area',mm2:12e6,source:'customer'});
  expect(areaOf({kind:'wardrobe-finish',target:'wardrobe'},r,size({width:cust(1500),height:cust(2000)}))).toEqual({kind:'area',mm2:3e6,source:'customer'});
  expect(areaOf({kind:'electrical',target:'other'},r,undefined)).toEqual({kind:'none'});
  expect(areaOf({kind:'furniture',target:'furniture'},r,undefined)).toEqual({kind:'none'});
 });
 it('wall area is never negative and never more than width × height (property)',()=>{
  const opening=fc.record({width:fc.integer({min:1,max:30000}),height:fc.integer({min:1,max:30000})});
  fc.assert(fc.property(fc.integer({min:1,max:30000}),fc.integer({min:1,max:30000}),fc.array(opening,{maxLength:10}),(w,h,openings)=>{
   const a=changeArea('wall-area',room(null,null,cust(h)),size({width:cust(w),openings}));
   if(a.kind!=='area')return false;
   const cut=openings.reduce((s,o)=>s+o.width*o.height,0);
   return a.mm2>=0&&a.mm2<=w*h&&a.mm2===Math.max(0,w*h-cut);
  }));
 });
});

describe('D109 furniture fit',()=>{
 it('compares the new piece with its free space',()=>{
  const space={spaceWidth:cust(1900),spaceDepth:cust(700)};
  expect(fits(size({width:cust(1800),height:cust(600),...space}))).toBe('fits');
  expect(fits(size({width:cust(1900),height:cust(700),...space}))).toBe('fits');
  expect(fits(size({width:cust(2000),height:cust(600),...space}))).toBe('too-wide');
  expect(fits(size({width:cust(1800),height:cust(800),...space}))).toBe('too-deep');
  expect(fits(size({width:cust(2000),height:cust(800),...space}))).toBe('too-big');
  expect(fits(size({width:cust(2000),height:cust(800)}))).toBe('unknown');
  expect(fits(EMPTY_SIZE)).toBe('unknown');
 });
});

describe('D109 stored measurements',()=>{
 it('accepts whole, positive lengths up to 30 m with a known source',()=>{
  expect(isLengthOrNull(null)).toBe(true);
  expect(isLengthOrNull(cust(1))).toBe(true);
  expect(isLengthOrNull(pro(30000))).toBe(true);
  for(const v of [cust(0),cust(-5),cust(1.5),cust(30001),{mm:100,source:'photo'},{mm:'100',source:'customer'},{},undefined,7])expect(isLengthOrNull(v),JSON.stringify(v)).toBe(false);
 });
 it('accepts rooms and sizes as the planner writes them and refuses damaged ones',()=>{
  expect(isRoom(EMPTY_ROOM)).toBe(true);
  expect(isRoom(room(cust(3000),pro(4000),cust(2700)))).toBe(true);
  expect(isRoom(null)).toBe(false);
  expect(isRoom({length:cust(0),width:null,height:null})).toBe(false);
  expect(isChangeSize(EMPTY_SIZE)).toBe(true);
  expect(isChangeSize(size({width:cust(3000),openings:Array.from({length:10},()=>({width:900,height:2100}))}))).toBe(true);
  expect(isChangeSize(size({openings:Array.from({length:11},()=>({width:900,height:2100}))}))).toBe(false);
  expect(isChangeSize(size({openings:[{width:0,height:2100}]}))).toBe(false);
  expect(isChangeSize(size({openings:[{width:900.5,height:2100}]}))).toBe(false);
  expect(isChangeSize(size({openings:[{width:30001,height:2100}]}))).toBe(false);
  expect(isChangeSize({...EMPTY_SIZE,openings:'none'})).toBe(false);
  expect(isChangeSize({...EMPTY_SIZE,spaceDepth:cust(-1)})).toBe(false);
  expect(isChangeSize(null)).toBe(false);
 });
});

describe('regression: work on the ceiling is measured like the ceiling (builder fix)', () => {
  it('paint on the ceiling uses room length × width, not wall width × height', () => {
    const room={length:{mm:3000,source:'customer' as const},width:{mm:4000,source:'customer' as const},height:null};
    // 3000 mm × 4000 mm = 12 000 000 mm²; the wall rule would need a wall width and the room height instead.
    expect(areaOf({kind:'paint',target:'ceiling'},room,undefined)).toEqual({kind:'area',mm2:12_000_000,source:'customer'});
    expect(areaOf({kind:'paint',target:'wall'},room,undefined)).toEqual({kind:'missing',need:['width','room-height']});
  });
});
