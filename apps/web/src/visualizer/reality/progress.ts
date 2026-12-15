import {planned} from './changes';
import type {PlanChange} from './changes';
import type {Guide} from './guide';

/**
 * D109 renovation progress. With a guide, one item per task (the guide already holds the general steps). Without a
 * guide (no AI), fixed milestones around one item per planned change, so the customer can still track the work.
 * Ticks are kept by item id on the device; ids are stable ('m:…' milestones, 'c:<change id>', 't:<task id>').
 */
export type Milestone='measure'|'materials'|'protect'|'inspect';
export interface ProgressItem {readonly id:string;readonly milestone:Milestone|null;readonly changeId:string|null;readonly taskId:string|null}
export function progressItems(changes:readonly PlanChange[],guide:Guide|null):ProgressItem[]{
 if(guide&&guide.tasks.length)return guide.tasks.map(t=>({id:`t:${t.id}`,milestone:null,changeId:null,taskId:t.id}));
 const m=(milestone:Milestone):ProgressItem=>({id:`m:${milestone}`,milestone,changeId:null,taskId:null});
 return [m('measure'),m('materials'),m('protect'),...planned(changes).map(c=>({id:`c:${c.id}`,milestone:null,changeId:c.id,taskId:null})),m('inspect')];
}
/** Done and total for the current items (ticks of items no longer on the list do not count). */
export function progress(items:readonly ProgressItem[],ticks:Readonly<Record<string,boolean>>):{done:number;total:number;percent:number}{
 const done=items.filter(i=>ticks[i.id]===true).length,total=items.length;
 return {done,total,percent:total?Math.round(done*100/total):0};
}
