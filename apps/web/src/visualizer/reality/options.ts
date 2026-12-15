import type {ChangeKind,Priority} from './model';
import {planned} from './changes';
import type {PlanChange} from './changes';

/**
 * D109 budget-based options: three variations of the SAME approved design, never three new designs. No prices are
 * invented (no verified price data exists): costs are relative words only. A tier decides which planned changes are
 * done now and which material level each uses; alternatives explain the trade-off in plain words.
 */
export type Tier='budget'|'balanced'|'premium';
export const TIERS:readonly Tier[]=['budget','balanced','premium'];
export type CostLevel='lower'|'medium'|'higher';
export interface Alternative {readonly id:string;readonly cost:CostLevel}
/** Material alternatives per kind of work, cheapest first. Ids name message keys `dr_alt_<id>` and `dr_altWhy_<id>`. */
export const ALTERNATIVES:Readonly<Partial<Record<ChangeKind,readonly Alternative[]>>>={
 'paint':[{id:'distemper',cost:'lower'},{id:'emulsion',cost:'medium'},{id:'premium-emulsion',cost:'higher'}],
 'wallpaper':[{id:'paint-instead',cost:'lower'},{id:'wallpaper',cost:'medium'},{id:'textured-wallpaper',cost:'higher'}],
 'wall-tiles':[{id:'ceramic-wall',cost:'lower'},{id:'vitrified-wall',cost:'medium'},{id:'designer-wall',cost:'higher'}],
 'floor-tiles':[{id:'ceramic-floor',cost:'lower'},{id:'vitrified-floor',cost:'medium'},{id:'large-vitrified',cost:'higher'}],
 'marble-look':[{id:'marble-look-tile',cost:'lower'},{id:'large-marble-look',cost:'medium'},{id:'natural-marble',cost:'higher'}],
 'wood-flooring':[{id:'wood-look-tile',cost:'lower'},{id:'laminate-floor',cost:'medium'},{id:'engineered-wood',cost:'higher'}],
 'laminate':[{id:'basic-laminate',cost:'lower'},{id:'textured-laminate',cost:'medium'},{id:'premium-laminate',cost:'higher'}],
 'wardrobe-finish':[{id:'laminate-refacing',cost:'lower'},{id:'new-shutters',cost:'medium'},{id:'new-wardrobe',cost:'higher'}],
 'cabinet-finish':[{id:'laminate-refacing',cost:'lower'},{id:'new-shutters',cost:'medium'},{id:'new-cabinets',cost:'higher'}],
 'ceiling':[{id:'ceiling-paint',cost:'lower'},{id:'gypsum-ceiling',cost:'medium'},{id:'designer-ceiling',cost:'higher'}],
 'furniture':[{id:'refinish-furniture',cost:'lower'},{id:'ready-furniture',cost:'medium'},{id:'custom-furniture',cost:'higher'}],
};
const LEVEL:Readonly<Record<Tier,CostLevel>>={budget:'lower',balanced:'medium',premium:'higher'};
/** Which priorities a tier does now; the rest are listed as "can wait". Paint is always done: high impact, low cost. */
const DOES:Readonly<Record<Tier,readonly Priority[]>>={budget:['essential'],balanced:['essential','optional'],premium:['essential','optional','cosmetic']};

export interface TierLine {readonly changeId:string;readonly now:boolean;readonly alternative:Alternative|null}
/** The plan for one tier: every planned change, whether it is done now, and the material level suggested for it. */
export function tierPlan(tier:Tier,changes:readonly PlanChange[]):TierLine[]{
 return planned(changes).map(c=>{
  const list=ALTERNATIVES[c.kind]??null;
  const alternative=list?list.find(a=>a.cost===LEVEL[tier])??list[list.length-1]!:null;
  return {changeId:c.id,now:c.kind==='paint'||c.kind==='electrical'||DOES[tier].includes(c.priority),alternative};
 });
}
/** The customer's own choice per change (alternative id) overrides the tier's suggestion when it is a known one. */
export function chosenAlternative(change:Pick<PlanChange,'kind'>,tier:Tier,choice:string|undefined):Alternative|null{
 const list=ALTERNATIVES[change.kind];if(!list)return null;
 return list.find(a=>a.id===choice)??list.find(a=>a.cost===LEVEL[tier])??list[list.length-1]!;
}
export const isTier=(v:unknown):v is Tier=>TIERS.includes(v as Tier);
