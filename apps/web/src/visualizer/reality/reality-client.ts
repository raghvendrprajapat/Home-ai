import {send,TestAiError} from '../test-surface';
import type {Transport} from '../test-surface';
import {cleanText,planned} from './changes';
import type {PlanChange,Proposal} from './changes';
import {AI_NOTE_KINDS} from './feasibility';
import type {AiNote} from './feasibility';
import {isGuide} from './guide';
import type {Guide,GuideMaterial} from './guide';
import {areaOf,sqFt} from './measure';
import type {ChangeSize,Room} from './measure';
import {isChangeKind} from './model';
import {chosenAlternative} from './options';
import type {Tier} from './options';
import type {InspirationReading} from './plan-record';
import {TARGETS} from '../layers';
import type {Target} from '../layers';

/**
 * D109 the app side of POST /api/room-ai/plan (AI test mode, same access code as the other AI tools). Three steps:
 * find the changes between the room photo and the design, read an inspiration photo, and write the guide. Every
 * answer is checked again here (the server already checked it) before the planner uses it; anything that does not
 * fit is dropped, never half-used. The photos are sent only after the customer agreed (AiConsent) and only for the
 * step they asked for.
 */
export const PLAN_TIMEOUT_MS=110_000;
export type Lang='en'|'hi';
export interface PlanAiOptions {readonly base:string;readonly transport:Transport;readonly code:()=>string|null}
export interface Analysis {readonly proposals:readonly Proposal[];readonly notes:readonly AiNote[]}

const url=(base:string)=>`${base.replace(/\/+$/,'')}/room-ai/plan`;
const strings=(v:unknown,max:number,len:number):string[]=>Array.isArray(v)?v.filter((x):x is string=>typeof x==='string').map(x=>x.trim().slice(0,len)).filter(Boolean).slice(0,max):[];

export function readAnalysis(body:Record<string,unknown>):Analysis{
 const proposals=(Array.isArray(body.changes)?body.changes:[]).flatMap((c:Record<string,unknown>)=>!!c&&typeof c==='object'&&isChangeKind(c.kind)&&TARGETS.includes(c.target as Target)
  &&(c.confidence==='high'||c.confidence==='medium'||c.confidence==='low')
  ?[{kind:c.kind,target:c.target as Target,existing:cleanText(c.existing),desired:cleanText(c.desired),confidence:c.confidence} satisfies Proposal]:[]).slice(0,12);
 const notes=(Array.isArray(body.notes)?body.notes:[]).flatMap((n:Record<string,unknown>)=>!!n&&typeof n==='object'&&AI_NOTE_KINDS.includes(n.kind as AiNote['kind'])&&typeof n.text==='string'&&n.text.trim()
  ?[{kind:n.kind as AiNote['kind'],text:n.text.trim().slice(0,300)}]:[]).slice(0,8);
 return {proposals,notes};
}
export function readInspiration(body:Record<string,unknown>):InspirationReading{
 // Only whole #rrggbb values count, and a bad entry never takes the place of a good one.
 const colours=(Array.isArray(body.colours)?body.colours:[]).flatMap(c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c.trim())?[c.trim().toLowerCase()]:[]).slice(0,6);
 return {colours,materials:strings(body.materials,6,80),style:typeof body.style==='string'?body.style.trim().slice(0,200):''};
}
/** The guide as the app keeps it (known fields only), or null when the answer does not fit the guide format. */
export function readGuide(body:Record<string,unknown>,lang:Lang,now:number):Guide|null{
 const guide={tasks:Array.isArray(body.tasks)?body.tasks:[],language:lang,createdAt:now};
 if(!isGuide(guide))return null;
 return {language:lang,createdAt:now,tasks:guide.tasks.map(t=>({
  id:t.id,changeIds:[...t.changeIds],general:t.general,phase:t.phase,title:t.title,why:t.why,where:t.where,
  materials:t.materials.map((m:GuideMaterial)=>({name:m.name,purpose:m.purpose})),tools:[...t.tools],prep:[...t.prep],steps:[...t.steps],
  help:t.help,helpWhy:t.helpWhy,dependsOn:[...t.dependsOn],output:t.output,checklist:[...t.checklist],cautions:[...t.cautions],
  electrician:t.electrician,...(t.wiringRemoved===undefined?{}:{wiringRemoved:t.wiringRemoved}),
 }))};
}

const ROUND=(mm:number|undefined)=>mm===undefined?null:Math.round(mm/304.8*10)/10;
/** What the guide step sends: confirmed changes with their area (sq ft, when measured) and chosen material level, and what is kept as it is. */
export function guidePayload(changes:readonly PlanChange[],room:Room,sizes:Readonly<Record<string,ChangeSize>>,tier:Tier,choices:Readonly<Record<string,string>>){
 return {
  changes:planned(changes).map(c=>{
   const area=areaOf(c,room,sizes[c.id]),alt=chosenAlternative(c,tier,choices[c.id]);
   return {id:c.id,kind:c.kind,target:c.target,existing:c.existing,desired:c.desired,areaSqFt:area.kind==='area'?Math.round(sqFt(area.mm2)):null,level:alt?.id??''};
  }),
  keep:changes.filter(c=>c.state==='retained').map(c=>({kind:c.kind,target:c.target})),
  roomFt:{length:ROUND(room.length?.mm),width:ROUND(room.width?.mm),height:ROUND(room.height?.mm)},tier,
 };
}

export function createPlanAi(options:PlanAiOptions){
 const go=async(form:FormData,signal:AbortSignal)=>{
  const code=options.code();
  if(!code)throw new TestAiError('NEED_CODE');
  return send(options.transport,url(options.base),form,code,signal,PLAN_TIMEOUT_MS);
 };
 return {
  async analyse(before:Blob,after:Blob,known:readonly Pick<PlanChange,'kind'|'target'>[],lang:Lang,signal:AbortSignal):Promise<Analysis>{
   const form=new FormData();
   form.append('step','analyse');form.append('lang',lang);
   form.append('before',before,'before.jpg');form.append('after',after,'after.jpg');
   form.append('known',JSON.stringify(known.slice(0,20).map(k=>({kind:k.kind,target:k.target}))));
   return readAnalysis(await go(form,signal));
  },
  async inspiration(photo:Blob,lang:Lang,signal:AbortSignal):Promise<InspirationReading>{
   const form=new FormData();
   form.append('step','inspiration');form.append('lang',lang);form.append('photo',photo,'inspiration.jpg');
   return readInspiration(await go(form,signal));
  },
  async guide(payload:ReturnType<typeof guidePayload>,lang:Lang,signal:AbortSignal,now=Date.now()):Promise<Guide|null>{
   const form=new FormData();
   form.append('step','guide');form.append('lang',lang);form.append('plan',JSON.stringify(payload));
   return readGuide(await go(form,signal),lang,now);
  },
 };
}
export type PlanAi=ReturnType<typeof createPlanAi>;
