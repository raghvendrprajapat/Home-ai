import {message} from '../i18n/messages';
import type {Locale,MessageKey} from '../i18n/messages';
import {FEEDBACK_REASONS} from './design-projects';
import type {DesignFeedback,FeedbackReason} from './design-projects';

const reasonKey:Record<FeedbackReason,MessageKey>={layout:'designReason_layout',unrealistic:'designReason_unrealistic',style:'designReason_style',artifacts:'designReason_artifacts',other:'designReason_other'};

/**
 * Batch 4 (MASTER §3.11 result feedback): 👍 / 👎 on the shown version, and for 👎 optional reasons. Tapping the chosen
 * thumb again clears it. The answer is kept with the version on this phone only; nothing is sent.
 */
export function ResultFeedback({locale,feedback,disabled,onChange}:{locale:Locale;feedback:DesignFeedback|null|undefined;disabled?:boolean;onChange(next:{vote:'up'|'down';reasons:readonly FeedbackReason[]}|null):void}){
 const t=(key:MessageKey)=>message(locale,key as 'brandName'); // plain keys only
 const vote=feedback?.vote??null,reasons=feedback?.reasons??[];
 const pick=(next:'up'|'down')=>onChange(vote===next?null:{vote:next,reasons:[]});
 const toggle=(r:FeedbackReason)=>onChange({vote:'down',reasons:reasons.includes(r)?reasons.filter(x=>x!==r):[...reasons,r]});
 return <div className="design-feedback" role="group" aria-labelledby="design-feedback-title" data-testid="design-feedback">
  <p id="design-feedback-title" className="design-legend">{t('designFeedbackTitle')}</p>
  <div className="design-actions">
   <button type="button" className="design-secondary" aria-pressed={vote==='up'} disabled={disabled} onClick={()=>pick('up')}><span aria-hidden="true">👍</span> {t('designFeedbackUp')}</button>
   <button type="button" className="design-secondary" aria-pressed={vote==='down'} disabled={disabled} onClick={()=>pick('down')}><span aria-hidden="true">👎</span> {t('designFeedbackDown')}</button>
  </div>
  {vote==='down'&&<fieldset className="design-chips"><legend className="design-help">{t('designFeedbackWhy')}</legend>
   {FEEDBACK_REASONS.map(r=><label key={r} className="design-chip"><input type="checkbox" checked={reasons.includes(r)} disabled={disabled} onChange={()=>toggle(r)}/><span>{t(reasonKey[r])}</span></label>)}
  </fieldset>}
  <p className="design-help" role="status">{vote?t('designFeedbackSaved'):t('designFeedbackNote')}</p>
 </div>;
}
