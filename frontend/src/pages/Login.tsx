import { useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { ApiError, signIn, type User } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import '../styles/flows.css';
import '../styles/reports.css';

export function Login({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const { lang, setLang, t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setProblem('');
    try {
      onSignedIn(await signIn(String(form.get('email')), String(form.get('password'))));
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setProblem(status === 401 || status === 400 ? t('The email or password is incorrect.', 'Email hoặc mật khẩu không đúng.')
        : status === 429 ? t('Too many attempts. Wait a minute and try again.', 'Bạn đã thử quá nhiều lần. Hãy chờ một phút rồi thử lại.')
        : t('Could not reach the Portal API. Check that it is running.', 'Không kết nối được API của Portal. Hãy kiểm tra API đang chạy.'));
      setBusy(false);
    }
  }

  return <main className="sign-in flow-page">
    <form className="flow-card report-section report-stack" onSubmit={submit}>
      <div className="sign-in-brand"><div className="brand-mark"><ShieldCheck size={23} strokeWidth={1.8} /></div>
        <div><h1>{t('Sign in', 'Đăng nhập')}</h1><p className="report-note">N5.2 API Security Portal</p></div></div>
      <label className="report-field"><span className="flow-label">Email</span>
        <input name="email" type="email" autoComplete="username" required autoFocus /></label>
      <label className="report-field"><span className="flow-label">{t('Password', 'Mật khẩu')}</span>
        <input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
      {problem && <div role="alert" className="report-message">{problem}</div>}
      <button className="report-button report-button-primary" type="submit" disabled={busy}>
        {busy ? t('Signing in…', 'Đang đăng nhập…') : t('Sign in', 'Đăng nhập')}</button>
      <p className="report-note">{t('No account yet? Ask an administrator to create one.', 'Chưa có tài khoản? Hãy nhờ quản trị viên tạo.')}</p>
      <div className="language-switch"><button type="button" aria-pressed={lang === 'vi'} onClick={() => setLang('vi')}>VI</button><span>/</span>
        <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button></div>
    </form>
  </main>;
}
