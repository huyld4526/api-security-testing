import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { ApiError, signIn, type User } from '../lib/api';
import { useLanguage } from '../lib/i18n';

// The mirrored site's prebuilt sign-in card, wired to the real login.
export function Login({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const { t } = useLanguage();
  const email = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => { email.current!.focus(); }, []);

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
        : t('We cannot reach the server. Please try again shortly.', 'Không kết nối được máy chủ. Vui lòng thử lại sau.'));
      setBusy(false);
    }
  }

  return <div className="_7TnBkG_container n52-login">
    <div className="_7TnBkG_mainContent">
      <form className="_7TnBkG_output" onSubmit={submit}>
        <div className="_7TnBkG_logoContainer"><img src="/shield.svg" width="28" height="30" alt="" /></div>
        <h3>{t('Sign in', 'Đăng nhập')}</h3>
        <p>{t('No account yet? Ask your administrator to create one.', 'Chưa có tài khoản? Hãy nhờ quản trị viên tạo giúp.')}</p>
        <hr />
        <label className="_7TnBkG_inputBox"><span>Email</span>
          <input ref={email} className="_7TnBkG_input" name="email" type="email" autoComplete="username" required /></label>
        <div className="_7TnBkG_inputBox">
          <span><label htmlFor="login-password">{t('Password', 'Mật khẩu')}</label></span>
          <div className="_7TnBkG_input n52-password">
            <input id="login-password" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} />
            <button type="button" aria-label={visible ? t('Hide password', 'Ẩn mật khẩu') : t('Show password', 'Hiện mật khẩu')} onClick={() => setVisible(!visible)}>
              {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
            </button>
          </div>
        </div>
        {problem && <div role="alert" className="n52-notice n52-notice-error">{problem}</div>}
        <button className="_7TnBkG_button n52-btn n52-btn-primary" type="submit" disabled={busy}>{busy ? t('Signing in…', 'Đang đăng nhập…') : t('Sign in', 'Đăng nhập')}</button>
      </form>
    </div>
  </div>;
}
