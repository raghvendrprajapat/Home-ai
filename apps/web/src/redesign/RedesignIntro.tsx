import {useState} from 'react';
import {message} from '../i18n/messages';
import type {Locale,MessageKey} from '../i18n/messages';
import {Icon} from '../ui/Icon';
import type {IconName} from '../ui/Icon';

/** Batch 4 (MASTER §3.11 first run): remembered on this device once the intro is skipped or finished. */
export const INTRO_KEY='gharplan.redesign.introSeen.v1';
export function introSeen(storage:Pick<Storage,'getItem'>|undefined=globalThis.localStorage):boolean{
 try{return storage?.getItem(INTRO_KEY)==='1';}catch{return false;}
}
export function rememberIntro(storage:Pick<Storage,'setItem'>|undefined=globalThis.localStorage):void{
 try{storage?.setItem(INTRO_KEY,'1');}catch{/* private mode: the intro shows again next time */}
}
const CARDS:readonly {icon:IconName;title:MessageKey;text:MessageKey}[]=[
 {icon:'photo',title:'designIntro1Title',text:'designIntro1Text'},
 {icon:'materials',title:'designIntro2Title',text:'designIntro2Text'},
 {icon:'star',title:'designIntro3Title',text:'designIntro3Text'},
];

/**
 * Batch 4 (MASTER §3.11): at most 3 short cards the first time AI Redesign opens, before any photo. Every card can be
 * skipped. The last card's main button opens the photo picker (the "Upload" first action); there is no sample photo yet.
 * No paywall and no account. The cards use the app's own line icons, nothing copied.
 */
export function RedesignIntro({locale,onDone,onChoosePhoto}:{locale:Locale;onDone():void;onChoosePhoto():void}){
 const t=(key:MessageKey)=>message(locale,key as 'brandName'); // plain keys only
 const [n,setN]=useState(0),card=CARDS[n]!,last=n===CARDS.length-1;
 const finish=()=>{rememberIntro();onDone();};
 return <section className="design-intro" aria-labelledby="design-intro-title" aria-roledescription={t('designIntroLabel')} data-testid="design-intro">
  <div className="design-intro-art" aria-hidden="true"><Icon name={card.icon}/></div>
  <p className="design-help" data-testid="design-intro-count">{message(locale,'designIntroCount',{n:n+1,total:CARDS.length})}</p>
  <h2 id="design-intro-title">{t(card.title)}</h2>
  <p>{t(card.text)}</p>
  <div className="design-actions">
   {last
    ?<button type="button" className="primary-button" onClick={()=>{finish();onChoosePhoto();}}><Icon name="photo"/>{t('designIntroChoose')}</button>
    :<button type="button" className="primary-button" onClick={()=>setN(n+1)}>{t('designIntroNext')}</button>}
   <button type="button" className="design-secondary" onClick={finish}>{last?t('designIntroClose'):t('designIntroSkip')}</button>
  </div>
 </section>;
}
