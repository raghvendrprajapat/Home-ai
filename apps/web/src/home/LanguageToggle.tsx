import { message } from '../i18n/messages';
import { useUi } from '../ui/state';

/** English / Hindi switch used on the start screen and in the Room Visualizer bar; the choice is remembered like the Settings one. */
export function LanguageToggle() {
  const ui = useUi();
  return <div className="lang-toggle" role="group" aria-label={message(ui.locale, 'language')}>
    <button type="button" aria-pressed={ui.locale === 'en'} lang="en" onClick={() => ui.setLocale('en')}>{message('en', 'english')}</button>
    <button type="button" aria-pressed={ui.locale === 'hi'} lang="hi" onClick={() => ui.setLocale('hi')}>{message('hi', 'hindi')}</button>
  </div>;
}
