import { message } from '../i18n/messages';
import type { MessageKey } from '../i18n/messages';
import { Icon } from '../ui/Icon';
import { useUi } from '../ui/state';
import { RoomPhotoPanel } from '../visualizer/RoomPhotoPanel';
import { LanguageToggle } from './LanguageToggle';

const steps: readonly MessageKey[] = ['roomStep1', 'roomStep2', 'roomStep3', 'roomStep4'];

/** D93: the Room Visualizer as its own section. It gets only the language, never the planner's store, so it cannot change a drawing. */
export function RoomVisualizerPage({ onHome }: { onHome(): void }) {
  const ui = useUi(), t = (key: MessageKey) => message(ui.locale, key as 'brandName'); // every key used here is plain text with no {slots}
  return <main className="section-page room-page" data-section="room">
    <header className="section-bar">
      <button type="button" className="home-button" aria-label={t('homeBackLabel')} onClick={onHome}><Icon name="home" /><span>{t('homeBack')}</span></button>
      <h1>{t('startRoomTitle')}</h1>
      <LanguageToggle />
    </header>
    <div className="section-body">
      <ol className="room-steps" aria-label={t('roomStepsLabel')}>{steps.map(step => <li key={step}>{t(step)}</li>)}</ol>
      <RoomPhotoPanel locale={ui.locale} />
    </div>
  </main>;
}
