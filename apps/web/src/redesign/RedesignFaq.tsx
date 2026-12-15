import {message} from '../i18n/messages';
import type {Locale,MessageKey} from '../i18n/messages';

/** Question and answer keys, in the order shown. Answers state only what the app really does today (D104). */
export const FAQ:readonly (readonly [MessageKey,MessageKey])[]=[
 ['designFaqCostQ','designFaqCostA'],['designFaqSentQ','designFaqSentA'],['designFaqKeptQ','designFaqKeptA'],
 ['designFaqChangedQ','designFaqChangedA'],['designFaqPhotoQ','designFaqPhotoA'],['designFaqDeleteQ','designFaqDeleteA'],
 ['designFaqExactQ','designFaqExactA'],['designFaqFeedbackQ','designFaqFeedbackA'],
];

/**
 * Batch 4 (MASTER §3.11 help centre, FAQ part): short questions and answers at the end of the AI Redesign page. Each one
 * opens on its own (native details/summary, keyboard and screen-reader friendly). The contact form needs a server and
 * is not built yet.
 */
export function RedesignFaq({locale}:{locale:Locale}){
 const t=(key:MessageKey)=>message(locale,key as 'brandName'); // plain keys only
 return <section className="design-faq" aria-labelledby="design-faq-title" data-testid="design-faq">
  <h2 id="design-faq-title">{t('designFaqTitle')}</h2>
  {FAQ.map(([q,a])=><details key={q} className="design-faq-item"><summary>{t(q)}</summary><p>{t(a)}</p></details>)}
 </section>;
}
