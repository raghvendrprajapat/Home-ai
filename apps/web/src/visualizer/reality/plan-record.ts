import {TARGETS} from '../layers';
import type {Target} from '../layers';
import {CONFIDENCES,MAX_CHANGES,MAX_TEXT,STATES} from './changes';
import type {PlanChange} from './changes';
import {AI_NOTE_KINDS} from './feasibility';
import type {AiNote} from './feasibility';
import {isGuide} from './guide';
import type {Guide} from './guide';
import {EMPTY_ROOM,isChangeSize,isRoom} from './measure';
import type {ChangeSize,Room,Unit} from './measure';
import {isChangeKind,isPriority} from './model';
import {isTier} from './options';
import type {Tier} from './options';

/**
 * D109 the "Make this design a reality" plan, kept on the device with its room photo session (D109-7): the confirmed
 * change list, measurements, chosen budget tier and alternatives, the optional inspiration photo and what the AI read
 * from it, AI practicality notes, the AI guide and the customer's ticks. Nothing here is uploaded by saving.
 */
export const PLAN_VERSION=1,MAX_NOTES=12;
export interface InspirationReading {readonly colours:readonly string[];readonly materials:readonly string[];readonly style:string}
export interface Inspiration {readonly jpeg:Uint8Array;readonly reading:InspirationReading|null}
export interface PlanRecord {
 readonly v:typeof PLAN_VERSION;
 /** The kept option the plan is for (null = the newest design on screen when it was made). */
 readonly optionId:string|null;
 readonly changes:readonly PlanChange[];
 readonly unit:Unit;
 readonly room:Room;
 readonly sizes:Readonly<Record<string,ChangeSize>>;
 readonly tier:Tier;
 /** Chosen alternative id per change id. */
 readonly choices:Readonly<Record<string,string>>;
 readonly inspiration:Inspiration|null;
 readonly notes:readonly AiNote[];
 readonly guide:Guide|null;
 readonly ticks:Readonly<Record<string,boolean>>;
 readonly updatedAt:number;
}
export const emptyPlan=(optionId:string|null,changes:readonly PlanChange[],now:number):PlanRecord=>({
 v:PLAN_VERSION,optionId,changes,unit:'ft',room:EMPTY_ROOM,sizes:{},tier:'balanced',choices:{},inspiration:null,notes:[],guide:null,ticks:{},updatedAt:now,
});

const HEX=/^#[0-9a-f]{6}$/,MATERIAL=/^(m_[a-z0-9_]{1,40}|custom|upload)$/;
const text=(v:unknown,max=MAX_TEXT):v is string=>typeof v==='string'&&v.length<=max;
const plainObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&!(v instanceof Uint8Array);
const recordOf=(v:unknown,ok:(x:unknown)=>boolean,max:number)=>plainObject(v)&&Object.keys(v).length<=max&&Object.values(v).every(ok);
export function isPlanChange(v:unknown):v is PlanChange{
 if(!plainObject(v))return false;
 const c=v as unknown as PlanChange;
 return text(c.id,40)&&c.id.length>0&&isChangeKind(c.kind)&&TARGETS.includes(c.target as Target)&&text(c.existing)&&text(c.desired)
  &&['visualizer','ai','customer'].includes(c.source)&&CONFIDENCES.includes(c.confidence)&&STATES.includes(c.state)
  &&isPriority(c.priority)&&(c.material===null||typeof c.material==='string'&&MATERIAL.test(c.material))&&(c.colour===null||typeof c.colour==='string'&&HEX.test(c.colour));
}
const isReading=(v:unknown):v is InspirationReading=>plainObject(v)&&Array.isArray(v.colours)&&v.colours.length<=6&&v.colours.every(x=>typeof x==='string'&&HEX.test(x))
 &&Array.isArray(v.materials)&&v.materials.length<=6&&v.materials.every(x=>text(x))&&text(v.style,200);
/** True for a plan as written by the planner (a damaged record is refused, never half-opened). */
export function isPlanRecord(v:unknown):v is PlanRecord{
 if(!plainObject(v))return false;
 const p=v as unknown as PlanRecord;
 if(p.v!==PLAN_VERSION||!(p.optionId===null||text(p.optionId,40))||!Array.isArray(p.changes)||p.changes.length>MAX_CHANGES||!p.changes.every(isPlanChange))return false;
 if(new Set(p.changes.map(c=>c.id)).size!==p.changes.length)return false;
 return (p.unit==='ft'||p.unit==='m')&&isRoom(p.room)&&recordOf(p.sizes,isChangeSize,MAX_CHANGES)&&isTier(p.tier)&&recordOf(p.choices,x=>text(x,40),MAX_CHANGES)
  &&(p.inspiration===null||plainObject(p.inspiration)&&p.inspiration.jpeg instanceof Uint8Array&&p.inspiration.jpeg.length>0&&(p.inspiration.reading===null||isReading(p.inspiration.reading)))
  &&Array.isArray(p.notes)&&p.notes.length<=MAX_NOTES&&p.notes.every(n=>plainObject(n)&&AI_NOTE_KINDS.includes(n.kind as AiNote['kind'])&&text(n.text,300))
  &&(p.guide===null||isGuide(p.guide))&&recordOf(p.ticks,x=>typeof x==='boolean',200)&&typeof p.updatedAt==='number'&&Number.isFinite(p.updatedAt);
}
