import { useLanguage } from '../lib/i18n';

export function Brand() {
  return <span className="brand"><img src="/shield.svg" width="34" height="36" alt="" /><span><b>N5.2</b> Security</span></span>;
}

export function LanguageSwitch() {
  const { lang, setLang, t } = useLanguage();
  return <div className="language" role="group" aria-label={t('Language', 'Ngôn ngữ')}>
    <button type="button" aria-pressed={lang === 'vi'} onClick={() => setLang('vi')}>VI</button>
    <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
  </div>;
}
