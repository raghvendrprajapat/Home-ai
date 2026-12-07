import fc from 'fast-check';
import {describe,expect,it,vi} from 'vitest';
import type {Pixels} from '../visualizer/photo-prep';
import {TestAiError} from '../visualizer/test-surface';
import type {Transport} from '../visualizer/test-surface';
import {createRedesignAi,designFields,editFields} from './redesign-client';
import type {DesignChoice,EditRequest} from './redesign-client';

// D95–D98 AI Redesign client. Claude-authored builder tests with a fake transport (no network, no canvas).
const photo:Pixels={width:600,height:400,data:new Uint8ClampedArray(600*400*4)};
const png=vi.fn<(p:Pixels,w:number,h:number)=>Promise<Blob>>(async(_p,w)=>new Blob([new Uint8Array(w>900?2000:1000)],{type:'image/png'}));
const choice:DesignChoice={mode:'interior',space:'living',style:'modern',custom:'',mood:null,palette:null,strictness:'strict',elements:[],maintenance:null};
const JPEG=[0xff,0xd8,0xff,0xe0,1,2,3,4,5];
const jpegB64=btoa(String.fromCharCode(...JPEG));
const transport=(status:number,body:unknown)=>{
 const calls:{url:string;form:FormData;headers:Record<string,string>}[]=[];
 const t:Transport={async post(url,form,headers,_signal,onUpload){calls.push({url,form,headers:{...headers}});onUpload?.(1);return {status,body};}};
 return {t,calls};
};
const sizedJpeg=(size:(w:number,h:number,q:number)=>number)=>vi.fn(async(_p:Pixels,w:number,h:number,q:number)=>new Blob([new Uint8Array(size(w,h,q))],{type:'image/jpeg'}));

describe('fields',()=>{
 it('always mode, space, style, strictness; custom words only with "my own style"; mood and palette only when chosen',()=>{
  expect(designFields(choice)).toEqual([['mode','interior'],['space','living'],['style','modern'],['strictness','strict']]);
  expect(designFields({...choice,custom:'ignored',mood:'calm',palette:'sage-cream'})).toEqual([['mode','interior'],['space','living'],['style','modern'],['strictness','strict'],['mood','calm'],['palette','sage-cream']]);
  expect(designFields({...choice,style:'custom',custom:`  ${'x'.repeat(310)} `})).toEqual([['mode','interior'],['space','living'],['style','custom'],['strictness','strict'],['custom','x'.repeat(300)]]);
 });
 it('garden: elements (at most 6) and maintenance are sent; for other modes they are never sent',()=>{
  const garden={...choice,mode:'garden' as const,space:'',elements:['lawn','trees','path','deck','pergola','water','seating'],maintenance:'low'};
  expect(designFields(garden)).toEqual([['mode','garden'],['space',''],['style','modern'],['strictness','strict'],['elements','lawn,trees,path,deck,pergola,water'],['maintenance','low']]);
  expect(designFields({...garden,mode:'interior',space:'living'})).toEqual([['mode','interior'],['space','living'],['style','modern'],['strictness','strict']]);
 });
});

describe('design',()=>{
 it('ONE POST to /room-ai/design with the code header, the photo as JPEG at the AI size, and the fields; returns the JPEG',async()=>{
  const {t,calls}=transport(200,{ok:true,image:jpegB64,width:992,height:672}),jpeg=sizedJpeg(()=>1000),phases:string[]=[];
  const ai=createRedesignAi({base:'https://x.example/api/',jpeg,png,transport:t,code:()=>'owner-code-2026'});
  const image=await ai.design(photo,{...choice,palette:'sandstone'},new AbortController().signal,p=>phases.push(p));
  expect(calls).toHaveLength(1);
  expect(calls[0]!.url).toBe('https://x.example/api/room-ai/design');
  expect(calls[0]!.headers).toEqual({'X-Room-AI-Code':'owner-code-2026'});
  // aiSize(600, 400) = 992 × 672 (worked out in tests/e2e-ai-test/room-ai-test.spec.ts).
  expect(jpeg).toHaveBeenCalledWith(photo,992,672,.9);
  const room=calls[0]!.form.get('room') as File;
  expect([room.name,room.type,room.size]).toEqual(['room.jpg','image/jpeg',1000]);
  expect([...calls[0]!.form.keys()]).toEqual(['room','mode','space','style','strictness','palette']);
  expect([image.type,[...new Uint8Array(await image.arrayBuffer())]]).toEqual(['image/jpeg',JPEG]);
  expect(phases).toEqual(['preparing','uploading','waiting','finishing']);
 });
 it('a big photo: the JPEG quality steps down, then the size, until it fits 3.4 MB',async()=>{
  const {t}=transport(200,{ok:true,image:jpegB64});
  const big:Pixels={width:1536,height:1024,data:new Uint8ClampedArray(0)};
  const jpeg=sizedJpeg((w,_h,q)=>q>.7||w>1300?4_000_000:3_000_000);
  await createRedesignAi({base:'b',jpeg,png,transport:t,code:()=>'c'}).design(big,choice,new AbortController().signal);
  // Long side 1536 → ⌊1536·0.85⌋ = 1305: 1305 × 870 rounds to 1312 × 864 (still wider than 1300) → ⌊1312·0.85⌋ = 1115:
  // 1115 × 743.3 rounds to 1120 × 736, where quality 0.7 fits.
  expect(jpeg.mock.calls.map(c=>[c[1],c[2],c[3]])).toEqual([[1536,1024,.9],[1536,1024,.8],[1536,1024,.7],[1312,864,.9],[1312,864,.8],[1312,864,.7],[1120,736,.9],[1120,736,.8],[1120,736,.7]]);
 });
 it('no code → NEED_CODE and nothing is sent; a 3:1+ photo → SHAPE; the server answer maps to the same codes as AI preview',async()=>{
  const {t,calls}=transport(200,{});const jpeg=sizedJpeg(()=>10);
  await expect(createRedesignAi({base:'b',jpeg,png,transport:t,code:()=>null}).design(photo,choice,new AbortController().signal)).rejects.toMatchObject({code:'NEED_CODE'});
  await expect(createRedesignAi({base:'b',jpeg,png,transport:t,code:()=>'c'}).design({width:1000,height:300,data:new Uint8ClampedArray(0)},choice,new AbortController().signal)).rejects.toMatchObject({code:'SHAPE'});
  expect(calls).toHaveLength(0);
  for(const [status,body,code] of [[401,{ok:false,code:'WRONG_CODE'},'WRONG_CODE'],[503,{ok:false,code:'NOT_SET_UP'},'NOT_SET_UP'],[422,{ok:false,code:'BLOCKED'},'BLOCKED'],[402,{ok:false,code:'BUDGET'},'BUDGET'],[400,{ok:false,code:'INVALID_REQUEST'},'UNEXPECTED'],[200,{ok:true,image:btoa('PNG!')},'RESULT']] as const){
   const ai=createRedesignAi({base:'b',jpeg,png,transport:transport(status,body).t,code:()=>'c'});
   const error=await ai.design(photo,choice,new AbortController().signal).catch((e:unknown)=>e);
   expect(error).toBeInstanceOf(TestAiError);expect((error as TestAiError).code).toBe(code);
  }
 });
 it('only one design at a time (RUNNING), and a cancel is an AbortError, not a problem',async()=>{
  const pending:(()=>void)[]=[];
  const slow:Transport={post:(_u,_f,_h,signal)=>new Promise((resolve,reject)=>{pending.push(()=>resolve({status:200,body:{ok:true,image:jpegB64}}));signal.addEventListener('abort',()=>reject(new DOMException('x','AbortError')));})};
  const ai=createRedesignAi({base:'b',jpeg:sizedJpeg(()=>10),png,transport:slow,code:()=>'c'}),controller=new AbortController();
  const first=ai.design(photo,choice,controller.signal);
  await vi.waitFor(()=>expect(pending).toHaveLength(1));
  await expect(ai.design(photo,choice,new AbortController().signal)).rejects.toMatchObject({code:'RUNNING'});
  controller.abort();
  await expect(first).rejects.toMatchObject({name:'AbortError'});
  // After the cancel a new design can start again.
  const again=ai.design(photo,choice,new AbortController().signal);
  await vi.waitFor(()=>expect(pending).toHaveLength(2));
  pending[1]!();
  await expect(again).resolves.toBeInstanceOf(Blob);
 });
 it('property: any photo shape from 1:3 to 3:1 is sent at a size the server accepts (multiples of 16, long side ≤ 1536, ≥ 655 360 pixels)',async()=>{
  await fc.assert(fc.asyncProperty(fc.integer({min:200,max:4000}),fc.double({min:1/3,max:3,noNaN:true}),async(w,ratio)=>{
   const h=Math.max(1,Math.round(w/ratio));fc.pre(w/h<=3&&h/w<=3);
   const jpeg=sizedJpeg(()=>10),{t}=transport(200,{ok:true,image:jpegB64});
   await createRedesignAi({base:'b',jpeg,png,transport:t,code:()=>'c'}).design({width:w,height:h,data:new Uint8ClampedArray(0)},choice,new AbortController().signal);
   const [,sw,sh]=jpeg.mock.calls[0]!;
   expect(sw%16).toBe(0);expect(sh%16).toBe(0);expect(Math.max(sw,sh)).toBeLessThanOrEqual(1536);expect(sw*sh).toBeGreaterThanOrEqual(655_360);
  }),{numRuns:60});
 });
});

const edit:EditRequest={action:'remove',item:null,itemText:'',material:null,colour:null,finish:null,keepLighting:true,level:null,density:null,lighting:null,text:'',style:null};
describe('D98 edit',()=>{
 it('fields: each tool sends only its own',()=>{
  expect(editFields(edit)).toEqual([]);
  expect(editFields({...edit,action:'replace',item:'sofa',itemText:'ignored',material:'velvet',colour:'#112233'})).toEqual([['item','sofa'],['material','velvet'],['colour','#112233']]);
  expect(editFields({...edit,action:'add',itemText:`  ${'w'.repeat(210)} `})).toEqual([['itemText','w'.repeat(200)]]);
  expect(editFields({...edit,action:'recolour',colour:'#abcdef',finish:'lime'})).toEqual([['colour','#abcdef'],['keepLighting','1']]);
  expect(editFields({...edit,action:'recolour',finish:'lime',keepLighting:false})).toEqual([['finish','lime'],['keepLighting','0']]);
  expect(editFields({...edit,action:'declutter',level:'full'})).toEqual([['level','full']]);
  expect(editFields({...edit,action:'furnish',density:'minimal',style:'japandi'})).toEqual([['density','minimal'],['style','japandi']]);
  expect(editFields({...edit,action:'furnish',density:'minimal',style:'custom'})).toEqual([['density','minimal']]);
  expect(editFields({...edit,action:'lighting',lighting:'night'})).toEqual([['lighting','night']]);
  expect(editFields({...edit,action:'refine',text:' warmer '})).toEqual([['text','warmer']]);
 });
 it('with a mask: the picture as PNG and the mask as an alpha PNG, both at the AI size; transparent exactly where marked',async()=>{
  const {t,calls}=transport(200,{ok:true,image:jpegB64}),jpeg=sizedJpeg(()=>10);
  const mask=new Uint8Array(600*400);mask.fill(255,0,600*100); // the top quarter
  await createRedesignAi({base:'b',jpeg,png,transport:t,code:()=>'c'}).edit(photo,{...edit,action:'add',item:'plant'},mask,new AbortController().signal);
  expect(jpeg).not.toHaveBeenCalled();expect(png).toHaveBeenLastCalledWith(photo,992,672);
  const form=calls[0]!.form;
  expect([...form.keys()]).toEqual(['room','mask','action','item']);
  expect([(form.get('room') as File).name,(form.get('mask') as File).name,form.get('action')]).toEqual(['room.png','mask.png','add']);
  const bytes=new Uint8Array(await (form.get('mask') as Blob).arrayBuffer()),view=new DataView(bytes.buffer);
  expect([view.getUint32(16),view.getUint32(20),bytes[24],bytes[25]]).toEqual([992,672,8,6]); // IHDR: 992 × 672, 8-bit RGBA
 });
 it('without a mask: a JPEG like a design; a mask of the wrong size is refused before anything is sent',async()=>{
  const {t,calls}=transport(200,{ok:true,image:jpegB64}),jpeg=sizedJpeg(()=>10),ai=createRedesignAi({base:'b',jpeg,png,transport:t,code:()=>'c'});
  await ai.edit(photo,{...edit,action:'lighting',lighting:'golden'},null,new AbortController().signal);
  expect([...calls[0]!.form.keys()]).toEqual(['room','action','lighting']);
  expect((calls[0]!.form.get('room') as File).name).toBe('room.jpg');
  await expect(ai.edit(photo,edit,new Uint8Array(10),new AbortController().signal)).rejects.toMatchObject({code:'UNEXPECTED'});
  expect(calls).toHaveLength(1);
 });
});
