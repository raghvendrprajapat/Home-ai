import { message } from '../i18n/messages';
import type { MessageKey } from '../i18n/messages';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/Icon';
import { useUi } from '../ui/state';
import { LanguageToggle } from './LanguageToggle';

type Choice = 'room' | 'planner' | 'redesign' | 'repair';
const cards: readonly { id: Choice; icon: IconName; title: MessageKey; lead: MessageKey; steps: readonly MessageKey[]; note: MessageKey; cta: MessageKey }[] = [
  { id: 'room', icon: 'photo', title: 'startRoomTitle', lead: 'startRoomLead', steps: ['startRoomStep1', 'startRoomStep2', 'startRoomStep3'], note: 'startRoomNote', cta: 'startRoomCta' },
  { id: 'redesign', icon: 'copilot', title: 'startDesignTitle', lead: 'startDesignLead', steps: ['startDesignStep1', 'startDesignStep2', 'startDesignStep3'], note: 'startDesignNote', cta: 'startDesignCta' },
  { id: 'repair', icon: 'materials', title: 'startRepairTitle', lead: 'startRepairLead', steps: ['startRepairStep1', 'startRepairStep2', 'startRepairStep3'], note: 'startRepairNote', cta: 'startRepairCta' },
  { id: 'planner', icon: 'home', title: 'startHomeTitle', lead: 'startHomeLead', steps: ['startHomeStep1', 'startHomeStep2', 'startHomeStep3'], note: 'startHomeNote', cta: 'startHomeCta' },
];

/** D93: the first screen. Clearly separate things to do (D95: three); the choice opens one whole section and the other stays out of the way. */
export function StartScreen({ onOpen }: { onOpen(choice: Choice): void }) {
  const ui = useUi(), t = (key: MessageKey) => message(ui.locale, key as 'brandName'); // every key used here is plain text with no {slots}
  return <main className="start-page" data-section="home">
    <header className="start-bar"><p className="start-brand"><span className="brand-mark" aria-hidden="true">⌂</span>{t('brandName')}</p><LanguageToggle /></header>
    <div className="start-main">
      <h1 className="start-title">{t('startTitle')}</h1>
      <p className="start-hint">{t('startHint')}</p>
      <div className="start-cards">{cards.map(card => <section key={card.id} className="start-card" data-choice={card.id} aria-labelledby={`start-${card.id}`}>
        <span className="start-card-icon"><Icon name={card.icon} /></span>
        <h2 id={`start-${card.id}`}>{t(card.title)}</h2>
        <p className="start-lead">{t(card.lead)}</p>
        <ol className="start-steps">{card.steps.map(step => <li key={step}>{t(step)}</li>)}</ol>
        <p className="start-note">{t(card.note)}</p>
        <button type="button" className="primary-button start-cta" onClick={() => onOpen(card.id)}>{t(card.cta)}</button>
      </section>)}</div>
    </div>
  </main>;
}
