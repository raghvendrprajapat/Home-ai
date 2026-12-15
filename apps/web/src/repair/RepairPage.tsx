import { useEffect, useRef, useState } from 'react';
import { message } from '../i18n/messages';
import type { MessageKey } from '../i18n/messages';
import { LanguageToggle } from '../home/LanguageToggle';
import { Icon } from '../ui/Icon';
import { useUi } from '../ui/state';
import { PhotosStep, releasePhotos } from './PhotosStep';
import type { PreparedPhoto } from './photo-pipeline';

const steps: readonly MessageKey[] = ['repairStep1', 'repairStep2', 'repairStep3', 'repairStep4'];

/**
 * D101 Home repair check, the fourth start-screen section (HR01: the empty shell). Like the other sections it gets only
 * the language, never the planner's store. The Photos step is HR07; details, the AI check, the report and "My checks" are added by the
 * next cards (docs/plan/home-repair/03-task-cards.md); nothing here reads or sends any data yet.
 */
export function RepairPage({ onHome }: { onHome(): void }) {
  const ui = useUi(), [photos, setPhotos] = useState<readonly PreparedPhoto[]>([]), photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(() => () => releasePhotos(photosRef.current), []); // the pictures live only while this page is open
  const t = (key: MessageKey) => message(ui.locale, key as 'brandName'); // every key used here is plain text with no {slots}
  return <main className="section-page repair-page" data-section="repair">
    <header className="section-bar">
      <button type="button" className="home-button" aria-label={t('homeBackLabel')} onClick={onHome}><Icon name="home" /><span>{t('homeBack')}</span></button>
      <h1>{t('startRepairTitle')}</h1>
      <LanguageToggle />
    </header>
    <div className="section-body">
      <ol className="room-steps" aria-label={t('roomStepsLabel')}>{steps.map(step => <li key={step}>{t(step)}</li>)}</ol>
      <PhotosStep locale={ui.locale} photos={photos} onChange={setPhotos} />
      <p className="start-note">{t('repairBuilding')}</p>
      <section className="repair-checks" aria-labelledby="repair-my-checks">
        <h2 id="repair-my-checks">{t('repairMyChecks')}</h2>
        <p>{t('repairNoChecks')}</p>
      </section>
    </div>
  </main>;
}
