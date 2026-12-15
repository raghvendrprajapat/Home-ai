import {RULES} from './model';
import {planned,waiting} from './changes';
import type {PlanChange} from './changes';
import {areaOf,fits,measureOf} from './measure';
import type {ChangeSize,Room} from './measure';

/**
 * D109 practicality review. Rule-based: the app never claims a design is physically possible; it lists what must be
 * measured, what needs a professional, and conflicts it can prove from the customer's own numbers (a piece wider than
 * its space). AI notes are shown as "needs checking", never as facts.
 */
export type WarningLevel='conflict'|'pro'|'check';
export type WarningKey='measure'|'ceiling'|'structural'|'electrical'|'floorLevel'|'wallSurface'|'carpentry'|'furnitureFit'|'furnitureUnknown'
 |'openingsTooBig'|'aiGuess'|'aiNote';
export interface Warning {readonly id:string;readonly level:WarningLevel;readonly key:WarningKey;readonly changeId:string|null;readonly detail:string}
/** A practicality note from the AI comparison (D109-2): its topic and short cleaned words. */
export type AiNoteKind='fit'|'door'|'ceiling'|'pattern'|'carpentry'|'surface'|'other';
export const AI_NOTE_KINDS:readonly AiNoteKind[]=['fit','door','ceiling','pattern','carpentry','surface','other'];
export interface AiNote {readonly kind:AiNoteKind;readonly text:string}
const ORDER:Readonly<Record<WarningLevel,number>>={conflict:0,pro:1,check:2};

export function review(changes:readonly PlanChange[],room:Room,sizes:Readonly<Record<string,ChangeSize>>,notes:readonly AiNote[]):Warning[]{
 const out:Warning[]=[];
 const add=(level:WarningLevel,key:WarningKey,changeId:string|null,detail='')=>out.push({id:`${key}:${changeId??''}:${out.length}`,level,key,changeId,detail});
 for(const c of planned(changes)){
  const rule=RULES[c.kind],size=sizes[c.id];
  const area=areaOf(c,room,size);
  if(area.kind==='missing')add('check','measure',c.id,area.need.join(','));
  if(c.kind==='electrical')add('pro','electrical',c.id);
  else if(c.kind==='ceiling')add('pro','ceiling',c.id);
  else if(rule.structural)add('pro','structural',c.id);
  if(c.kind==='floor-tiles'||c.kind==='marble-look'||c.kind==='wood-flooring')add('check','floorLevel',c.id);
  if(c.kind==='wall-tiles'||c.kind==='wallpaper'||c.kind==='paint')add('check','wallSurface',c.id);
  if(c.kind==='wardrobe-finish'||c.kind==='cabinet-finish'||c.kind==='laminate')add('check','carpentry',c.id);
  if(c.kind==='furniture'){
   const fit=size?fits(size):'unknown';
   if(fit==='unknown')add('check','furnitureUnknown',c.id);else if(fit!=='fits')add('conflict','furnitureFit',c.id,fit);
  }
  if(measureOf(c)==='wall-area'&&size?.width&&room.height&&area.kind==='area'&&area.mm2===0)add('conflict','openingsTooBig',c.id);
 }
 for(const c of waiting(changes))add('check','aiGuess',c.id);
 for(const n of notes)add('check','aiNote',null,`${n.kind}:${n.text}`);
 return out.sort((a,b)=>ORDER[a.level]-ORDER[b.level]);
}
