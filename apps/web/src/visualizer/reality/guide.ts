import {isHelp,isPhase,maxHelp,PHASES,RULES} from './model';
import type {Help,Phase} from './model';
import type {PlanChange} from './changes';

/**
 * D109 the step-by-step guide. The AI writes it per room (D109-8); the server checks and orders it; the app checks
 * it again here before showing it: every task belongs to a confirmed change (or is one of the fixed general tasks),
 * the help level is never below the app's rule for that work, and tasks run phase by phase in dependency order.
 */
export type GeneralTask='measure'|'finalise'|'protect'|'prepare'|'clean'|'inspect';
export const GENERAL:Readonly<Record<GeneralTask,{phase:Phase;rank:number}>>={
 measure:{phase:'A',rank:-3},finalise:{phase:'A',rank:-2},protect:{phase:'A',rank:-1},prepare:{phase:'B',rank:-1},clean:{phase:'D',rank:90},inspect:{phase:'D',rank:99},
};
export const GENERAL_TASKS=Object.keys(GENERAL) as GeneralTask[];
export interface GuideMaterial {readonly name:string;readonly purpose:string}
export interface GuideTask {
 readonly id:string;
 /** The confirmed changes this task makes visible (empty only for a general task). */
 readonly changeIds:readonly string[];
 readonly general:GeneralTask|null;
 readonly phase:Phase;
 readonly title:string;readonly why:string;readonly where:string;
 readonly materials:readonly GuideMaterial[];readonly tools:readonly string[];readonly prep:readonly string[];readonly steps:readonly string[];
 readonly help:Help;readonly helpWhy:string;
 readonly dependsOn:readonly string[];
 readonly output:string;readonly checklist:readonly string[];readonly cautions:readonly string[];
 /** The fixed "call a licensed electrician" card: no steps, no materials (D109-4). */
 readonly electrician:boolean;
 /** True when the server removed wiring steps the AI wrote (D109-4); the app then shows the electrician note. */
 readonly wiringRemoved?:boolean;
}
/** `basis` names the confirmed changes the guide was made for (`guideBasis`), so the app can say when it is out of date. */
export interface Guide {readonly tasks:readonly GuideTask[];readonly language:'en'|'hi';readonly createdAt:number;readonly basis?:string}
export const LIMITS={tasks:30,list:12,text:400,title:120} as const;

const str=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length<=max;
const strList=(v:unknown,max:number=LIMITS.list):v is string[]=>Array.isArray(v)&&v.length<=max&&v.every(x=>str(x,LIMITS.text));
/** True for a guide as the server returns and the device stores it. */
export function isGuide(v:unknown):v is Guide{
 if(!v||typeof v!=='object')return false;
 const g=v as Guide;
 if(g.language!=='en'&&g.language!=='hi'||typeof g.createdAt!=='number'||g.basis!==undefined&&!str(g.basis,2000)||!Array.isArray(g.tasks)||g.tasks.length>LIMITS.tasks)return false;
 return g.tasks.every(t=>!!t&&typeof t==='object'&&str(t.id,40)&&strList(t.changeIds,20)&&(t.general===null||GENERAL_TASKS.includes(t.general))&&isPhase(t.phase)
  &&str(t.title,LIMITS.title)&&str(t.why,LIMITS.text)&&str(t.where,LIMITS.text)&&Array.isArray(t.materials)&&t.materials.length<=LIMITS.list
  &&t.materials.every((m:GuideMaterial)=>!!m&&typeof m==='object'&&str(m.name,LIMITS.title)&&str(m.purpose,LIMITS.text))&&strList(t.tools)&&strList(t.prep)&&strList(t.steps,20)
  &&isHelp(t.help)&&str(t.helpWhy,LIMITS.text)&&strList(t.dependsOn,LIMITS.tasks)&&str(t.output,LIMITS.text)&&strList(t.checklist)&&strList(t.cautions)&&typeof t.electrician==='boolean'&&(t.wiringRemoved===undefined||typeof t.wiringRemoved==='boolean'));
}

/**
 * The app's own safety pass on a guide: drops tasks that belong to no confirmed change (and are not general tasks),
 * drops links to changes that are not confirmed, raises the help level to the rule table's minimum, and turns every
 * task of an `electrical` change into the electrician card. Idempotent.
 */
export function enforce(guide:Guide,changes:readonly PlanChange[]):Guide{
 const confirmed=new Map(changes.filter(c=>c.state==='confirmed').map(c=>[c.id,c]));
 const tasks=guide.tasks.flatMap(t=>{
  const ids=t.changeIds.filter(id=>confirmed.has(id));
  if(!ids.length&&!t.general)return [];
  const kinds=ids.map(id=>confirmed.get(id)!.kind);
  const floor=kinds.reduce<Help>((h,k)=>maxHelp(h,RULES[k].help),'diy');
  const electrician=t.electrician||kinds.includes('electrical');
  return [{...t,changeIds:ids,help:electrician?'pro-required':maxHelp(t.help,floor),electrician,
   ...(electrician?{materials:[],tools:[],prep:[],steps:[]}:{})}];
 });
 return {...guide,tasks:order(tasks,changes)};
}

/**
 * Orders tasks: phase A→D first, then dependencies, then the rule table's rank. A dependency on an unknown task or on
 * a later phase is ignored; a cycle is broken by taking the earliest remaining task of the earliest open phase. The result is a permutation.
 */
export function order<T extends Pick<GuideTask,'id'|'phase'|'dependsOn'|'changeIds'|'general'>>(tasks:readonly T[],changes:readonly Pick<PlanChange,'id'|'kind'>[]):T[]{
 const kindOf=new Map(changes.map(c=>[c.id,c.kind])),index=new Map(tasks.map((t,i)=>[t.id,i]));
 const rank=(t:T)=>t.general?GENERAL[t.general].rank:Math.min(...t.changeIds.map(id=>{const k=kindOf.get(id);return k?RULES[k].rank:50;}),50);
 const key=(i:number):[number,number,number]=>{const t=tasks[i]!;return [PHASES.indexOf(t.phase),rank(t),i];};
 const less=(a:number,b:number)=>{const x=key(a),y=key(b);return x[0]-y[0]||x[1]-y[1]||x[2]-y[2];};
 const deps=tasks.map(t=>new Set(t.dependsOn.map(id=>index.get(id)).filter((j):j is number=>j!==undefined&&j!==index.get(t.id)&&PHASES.indexOf(tasks[j]!.phase)<=PHASES.indexOf(t.phase))));
 const done=new Set<number>(),out:T[]=[];
 while(out.length<tasks.length){
  // Only tasks of the earliest phase still open may go next, so a loop among early tasks never lets later work jump ahead.
  const left=tasks.map((_,i)=>i).filter(i=>!done.has(i)),phase=Math.min(...left.map(i=>PHASES.indexOf(tasks[i]!.phase)));
  const pool=left.filter(i=>PHASES.indexOf(tasks[i]!.phase)===phase),ready=pool.filter(i=>[...deps[i]!].every(j=>done.has(j)));
  const next=(ready.length?ready:pool).sort(less)[0]!;
  done.add(next);out.push(tasks[next]!);
 }
 return out;
}
/** What a guide depends on: the confirmed changes (id, kind, target and wording), in a stable order. */
export const guideBasis=(changes:readonly PlanChange[]):string=>changes.filter(c=>c.state==='confirmed').map(c=>`${c.id}:${c.kind}:${c.target}:${c.desired}`).sort().join('|').slice(0,2000);
