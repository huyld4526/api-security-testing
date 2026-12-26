import { Shield } from 'lucide-react';
import { useLanguage } from '../lib/i18n';

export function Brand() {
  return <span className="brand"><span className="brand-mark" aria-hidden><Shield size={18} fill="currentColor" /></span>N5.2 Security</span>;
}

export function LanguageSwitch() {
  const { lang, setLang, t } = useLanguage();
  return <div className="language" role="group" aria-label={t('Language', 'Ngôn ngữ')}>
    <button type="button" aria-pressed={lang === 'vi'} onClick={() => setLang('vi')}>VI</button>
    <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
  </div>;
}
