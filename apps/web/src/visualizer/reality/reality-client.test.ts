import {describe,expect,it} from 'vitest';
import {TestAiError} from '../test-surface';
import type {Transport} from '../test-surface';
import {addChange,editChange} from './changes';
import type {PlanChange} from './changes';
import {EMPTY_ROOM} from './measure';
import {createPlanAi,guidePayload,readAnalysis,readGuide,readInspiration} from './reality-client';

// D109 the app side of /api/room-ai/plan. Builder tests with a fake transport: no network.
const jpeg=new Blob([new Uint8Array([0xff,0xd8,0xff,0xd9])],{type:'image/jpeg'});
function fakeTransport(status:number,body:unknown){
 const calls:{url:string;form:FormData;headers:Readonly<Record<string,string>>}[]=[];
 const transport:Transport={async post(url,form,headers){calls.push({url,form,headers});return {status,body};}};
 return {transport,calls};
}
const task=(over:Record<string,unknown>={})=>({id:'t1',changeIds:['c1'],general:null,phase:'C',title:'Paint',why:'',where:'',materials:[],tools:[],prep:[],steps:['Roll'],help:'diy',helpWhy:'',dependsOn:[],output:'',checklist:[],cautions:[],electrician:false,wiringRemoved:false,...over});

describe('reality client',()=>{
 it('analyse posts both photos, the known kinds only, the language and the access code to /room-ai/plan',async()=>{
  const {transport,calls}=fakeTransport(200,{ok:true,step:'analyse',changes:[{kind:'floor-tiles',target:'floor',existing:'old mosaic',desired:'grey tiles',confidence:'medium'}],notes:[{kind:'door',text:'Door may scrape'}]});
  const ai=createPlanAi({base:'https://app.example/api/',transport,code:()=>'owner-code-1'});
  const known:PlanChange[]=addChange([],'paint',()=>'c1','Sky blue');
  const out=await ai.analyse(jpeg,jpeg,known,'hi',new AbortController().signal);
  expect(calls).toHaveLength(1);
  expect(calls[0]!.url).toBe('https://app.example/api/room-ai/plan');
  expect(calls[0]!.headers).toEqual({'X-Room-AI-Code':'owner-code-1'});
  const f=calls[0]!.form;
  expect([f.get('step'),f.get('lang'),JSON.parse(String(f.get('known')))]).toEqual(['analyse','hi',[{kind:'paint',target:'wall'}]]);
  expect(f.get('before')).toBeInstanceOf(Blob);expect(f.get('after')).toBeInstanceOf(Blob);
  expect(out).toEqual({proposals:[{kind:'floor-tiles',target:'floor',existing:'old mosaic',desired:'grey tiles',confidence:'medium'}],notes:[{kind:'door',text:'Door may scrape'}]});
 });
 it('no access code → NEED_CODE before anything is sent',async()=>{
  const {transport,calls}=fakeTransport(200,{ok:true});
  const ai=createPlanAi({base:'/api',transport,code:()=>null});
  await expect(ai.inspiration(jpeg,'en',new AbortController().signal)).rejects.toEqual(new TestAiError('NEED_CODE'));
  expect(calls).toHaveLength(0);
 });
 it('server problems map to the test-mode codes (wrong code, busy, blocked)',async()=>{
  for(const [status,code,expected] of [[401,'WRONG_CODE','WRONG_CODE'],[429,'BUSY','BUSY'],[422,'BLOCKED','BLOCKED']] as const){
   const ai=createPlanAi({base:'/api',transport:fakeTransport(status,{ok:false,code}).transport,code:()=>'owner-code-1'});
   await expect(ai.guide(guidePayload([],EMPTY_ROOM,{},'balanced',{}),'en',new AbortController().signal)).rejects.toEqual(new TestAiError(expected));
  }
 });
 it('answers are checked again: unknown kinds, targets, confidences and note kinds are dropped; colours must be #rrggbb',()=>{
  expect(readAnalysis({changes:[{kind:'roof',target:'wall',confidence:'high'},{kind:'paint',target:'garden',confidence:'high'},{kind:'paint',target:'wall',confidence:'certain'},{kind:'decor',target:'wall',existing:'x',desired:'y',confidence:'low'}],notes:[{kind:'price',text:'cheap'},{kind:'fit',text:' '}]}))
   .toEqual({proposals:[{kind:'decor',target:'wall',existing:'x',desired:'y',confidence:'low'}],notes:[]});
  expect(readInspiration({colours:['#AABBCC','red','#12345','#00ff00'],materials:['Teak',3],style:'Warm'})).toEqual({colours:['#aabbcc','#00ff00'],materials:['Teak'],style:'Warm'});
 });
 it('a guide that does not fit the guide format is null; a good one keeps the language and time',()=>{
  expect(readGuide({tasks:[task()]},'en',5)).toEqual({tasks:[task()],language:'en',createdAt:5});
  expect(readGuide({tasks:[task({help:'anyone'})]},'en',5)).toBeNull();
  expect(readGuide({tasks:'none'},'hi',5)).toEqual({tasks:[],language:'hi',createdAt:5});
 });
 it('scenario-test finding: bad colour entries never push out good ones, and over-long hex values are refused, not cut',()=>{
  expect(readInspiration({colours:['x','y','z','#aabbccdd','1','2','#112233',' #445566 '],materials:[],style:''}).colours).toEqual(['#112233','#445566']);
 });
 it('scenario-test finding: a guide keeps only the known fields (an extra quantity or price never reaches the phone)',()=>{
  const g=readGuide({tasks:[task({quantity:'20 litres',materials:[{name:'Primer',purpose:'Seal',quantity:'2 tins',price:900}]})]},'en',5);
  expect(g).toEqual({tasks:[task({materials:[{name:'Primer',purpose:'Seal'}]})],language:'en',createdAt:5});
  expect(JSON.stringify(g)).not.toMatch(/quantity|price|litres|tins/);
 });
 it('guide payload: confirmed changes only, area in sq ft when measured, room in feet to 0.1, chosen material level',()=>{
  let list:PlanChange[]=addChange([],'floor-tiles',()=>'f1');
  list=addChange(list,'paint',()=>'p1');list=editChange(list,'p1',{state:'retained'});
  // 3048 mm = 10 ft; 3658 mm ≈ 12.0 ft; floor 3048 × 3658 = 11 149 584 mm² = 120.01 sq ft → 120.
  const room={length:{mm:3048,source:'customer' as const},width:{mm:3658,source:'customer' as const},height:null};
  // The retained paint is not a task but is sent as "keep as it is" so the guide does not change it (Part 11).
  expect(guidePayload(list,room,{},'premium',{})).toEqual({changes:[{id:'f1',kind:'floor-tiles',target:'floor',existing:'',desired:'',areaSqFt:120,level:'large-vitrified'}],keep:[{kind:'paint',target:'wall'}],roomFt:{length:10,width:12,height:null},tier:'premium'});
 });
});
