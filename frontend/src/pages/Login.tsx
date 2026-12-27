import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, LockKeyhole, X } from 'lucide-react';
import { ApiError, signIn, type User } from '../lib/api';
import { useLanguage } from '../lib/i18n';

export function Login({ onSignedIn, onClose }: { onSignedIn: (user: User) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [visible, setVisible] = useState(false);
  const email = useRef<HTMLInputElement>(null);
  useEffect(() => {
    dialog.current!.showModal();
    email.current!.focus();
  }, []);
  const { t } = useLanguage();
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
        : t('We cannot reach the server. Please try again shortly.', 'Không kết nối được máy chủ. Vui lòng thử lại sau.'));
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="modal" aria-labelledby="login-title" onClose={onClose} onCancel={event => { if (busy) event.preventDefault(); }}>
    <form className="stack welcome-form" onSubmit={submit}>
      <div className="panel-top"><LockKeyhole size={24} aria-hidden />
        <button type="button" className="icon-button" disabled={busy} aria-label={t('Close', 'Đóng')} onClick={() => dialog.current!.close()}><X size={20} aria-hidden /></button>
      </div>
      <div><h2 id="login-title">{t('Sign in', 'Đăng nhập')}</h2><p className="note">{t('Use your N5.2 Security account.', 'Dùng tài khoản N5.2 Security của bạn.')}</p></div>
      <label className="field"><span className="label">Email</span>
        <input ref={email} name="email" type="email" autoComplete="username" required /></label>
      <div className="field"><label htmlFor="login-password" className="label">{t('Password', 'Mật khẩu')}</label>
        <div className="password-field"><input id="login-password" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} />
          <button type="button" aria-label={visible ? t('Hide password', 'Ẩn mật khẩu') : t('Show password', 'Hiện mật khẩu')} onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>
      {problem && <div role="alert" className="notice notice-error">{problem}</div>}
      <button className="button button-large button-primary" type="submit" disabled={busy}>
        {busy ? t('Signing in…', 'Đang đăng nhập…') : t('Sign in', 'Đăng nhập')}</button>
      <p className="note">{t('No account yet? Ask your administrator to create one.', 'Chưa có tài khoản? Hãy nhờ quản trị viên tạo giúp.')}</p>
    </form>
  </dialog>;
}
