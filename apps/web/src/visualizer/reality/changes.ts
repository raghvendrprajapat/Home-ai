import {isLayerChange,TARGETS} from '../layers';
import type {LayerChange,Target} from '../layers';
import {isChangeKind,isPriority,RULES} from './model';
import type {ChangeKind,Priority} from './model';

/**
 * D109 "What needs to change in your room?": the list the plan is built from. Changes the customer made in the
 * Visualizer are certain and confirmed. AI guesses arrive as "proposed" with a confidence and count only after the
 * customer confirms them. "Kept as it is" (`retained`) is never planned. Pure functions; every edit returns a new list.
 */
export type ChangeSource='visualizer'|'ai'|'customer';
export type Confidence='certain'|'high'|'medium'|'low';
export type ChangeState='proposed'|'confirmed'|'retained'|'removed';
export const CONFIDENCES:readonly Confidence[]=['certain','high','medium','low'];
export const STATES:readonly ChangeState[]=['proposed','confirmed','retained','removed'];
export const MAX_CHANGES=20,MAX_TEXT=80;
export interface PlanChange {
 readonly id:string;
 readonly kind:ChangeKind;
 readonly target:Target;
 /** What is there now, in the customer's or the AI's words ('' = not said). */
 readonly existing:string;
 /** What the approved design shows ('' = not said). */
 readonly desired:string;
 readonly source:ChangeSource;
 readonly confidence:Confidence;
 readonly state:ChangeState;
 readonly priority:Priority;
 /** The Visualizer material id ('m_…', 'custom', 'upload') when the change came from the Visualizer. */
 readonly material:string|null;
 /** #rrggbb paint colour when known. */
 readonly colour:string|null;
}
/** Single-spaced text of at most MAX_TEXT characters (customer and AI words alike). */
export const cleanText=(raw:unknown):string=>typeof raw==='string'?raw.normalize('NFC').replace(/\p{Cc}/gu,' ').replace(/\s+/g,' ').trim().slice(0,MAX_TEXT).trim():'';

/** The kind of renovation work a Visualizer change means. The customer can correct it on the change card. */
export function kindFromLayer(layer:Pick<LayerChange,'target'|'kind'|'material'>):ChangeKind{
 const {target,kind,material}=layer;
 if(kind==='picture')return 'decor';
 if(target==='wardrobe')return 'wardrobe-finish';
 if(target==='cabinet')return 'cabinet-finish';
 if(target==='furniture')return 'furniture';
 if(kind==='paint')return 'paint';
 if(target==='ceiling')return 'ceiling';
 if(material.includes('wallpaper'))return 'wallpaper';
 if(material.includes('marble'))return target==='floor'?'marble-look':'wall-tiles';
 if(material.startsWith('m_wood'))return target==='floor'?'wood-flooring':'laminate';
 if(target==='floor')return 'floor-tiles';
 if(target==='wall')return 'wall-tiles';
 if(target==='door')return 'laminate';
 return 'other';
}

/** One confirmed change per Visualizer layer, in the order they were made. */
export function changesFromLayers(layers:readonly LayerChange[],newId:()=>string):PlanChange[]{
 return layers.filter(isLayerChange).slice(0,MAX_CHANGES).map(l=>{
  const kind=kindFromLayer(l);
  return {id:newId(),kind,target:l.target,existing:'',desired:cleanText(l.label),source:'visualizer',confidence:'certain',state:'confirmed',
   priority:RULES[kind].priority,material:l.material,colour:l.colour};
 });
}

export interface Proposal {readonly kind:ChangeKind;readonly target:Target;readonly existing:string;readonly desired:string;readonly confidence:Exclude<Confidence,'certain'>}
/**
 * Adds AI proposals. A proposal for a kind + area type that is already on the list only fills its empty "existing"
 * words (the customer's and the Visualizer's own records are never replaced). A proposal for something the customer
 * chose to keep (`retained`) or removed is not added again.
 */
export function mergeProposals(list:readonly PlanChange[],proposals:readonly Proposal[],newId:()=>string):PlanChange[]{
 const out=[...list];
 for(const p of proposals){
  if(!isChangeKind(p.kind)||!TARGETS.includes(p.target))continue;
  // Only the Visualizer and the customer are ever certain; an AI answer outside high/medium/low counts as low.
  const confidence:Confidence=p.confidence==='high'||p.confidence==='medium'?p.confidence:'low';
  const same=out.findIndex(c=>c.kind===p.kind&&c.target===p.target);
  if(same>=0){const c=out[same]!;if(!c.existing&&cleanText(p.existing))out[same]={...c,existing:cleanText(p.existing)};continue;}
  if(out.length>=MAX_CHANGES)break;
  out.push({id:newId(),kind:p.kind,target:p.target,existing:cleanText(p.existing),desired:cleanText(p.desired),source:'ai',confidence,state:'proposed',
   priority:RULES[p.kind].priority,material:null,colour:null});
 }
 return out;
}

export type ChangeEdit=Partial<Pick<PlanChange,'kind'|'target'|'existing'|'desired'|'state'|'priority'>>;
/** Applies the customer's edit; text is cleaned; an unknown id leaves the list unchanged. */
export function editChange(list:readonly PlanChange[],id:string,edit:ChangeEdit):PlanChange[]{
 return list.map(c=>{
  if(c.id!==id)return c;
  const kind=edit.kind&&isChangeKind(edit.kind)?edit.kind:c.kind;
  return {...c,kind,target:edit.target&&TARGETS.includes(edit.target)?edit.target:c.target,
   existing:edit.existing===undefined?c.existing:cleanText(edit.existing),desired:edit.desired===undefined?c.desired:cleanText(edit.desired),
   state:edit.state&&STATES.includes(edit.state)?edit.state:c.state,priority:edit.priority&&isPriority(edit.priority)?edit.priority:c.priority};
 });
}
/** A change the customer adds by hand: confirmed at once. */
export function addChange(list:readonly PlanChange[],kind:ChangeKind,newId:()=>string,desired=''):PlanChange[]{
 if(list.length>=MAX_CHANGES||!isChangeKind(kind))return [...list];
 return [...list,{id:newId(),kind,target:RULES[kind].target,existing:'',desired:cleanText(desired),source:'customer',confidence:'certain',state:'confirmed',priority:RULES[kind].priority,material:null,colour:null}];
}
/** The changes the plan is built from. */
export const planned=(list:readonly PlanChange[]):PlanChange[]=>list.filter(c=>c.state==='confirmed');
/** AI guesses still waiting for the customer's yes or no. */
export const waiting=(list:readonly PlanChange[]):PlanChange[]=>list.filter(c=>c.state==='proposed');
