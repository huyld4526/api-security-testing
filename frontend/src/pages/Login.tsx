import { useState, type FormEvent } from 'react';
import { FileText, MessageCircleHeart, UserCheck } from 'lucide-react';
import { Brand, LanguageSwitch } from '../components/Brand';
import { ApiError, signIn, type User } from '../lib/api';
import { useLanguage } from '../lib/i18n';

export function Login({ onSignedIn }: { onSignedIn: (user: User) => void }) {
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

  const steps = [
    { icon: FileText, title: t('AI reads your API', 'AI đọc API của bạn'), text: t('It proposes what is worth checking.', 'Và đề xuất những chỗ nên kiểm tra.') },
    { icon: UserCheck, title: t('You decide', 'Bạn quyết định'), text: t('Nothing runs until your team agrees.', 'Chưa có người trong nhóm đồng ý thì chưa chạy.') },
    { icon: MessageCircleHeart, title: t('Clear answers', 'Câu trả lời dễ hiểu'), text: t('What is wrong, why it matters, how to fix it.', 'Sai ở đâu, vì sao quan trọng, sửa thế nào.') },
  ];
  return <main className="welcome">
    <div className="welcome-form">
      <header><Brand /><LanguageSwitch /></header>
      <form className="stack" onSubmit={submit}>
        <div><h1>{t('Welcome back', 'Chào mừng bạn')}</h1><p className="note">{t('Sign in to see how your apps are doing.', 'Đăng nhập để xem tình trạng ứng dụng của bạn.')}</p></div>
        <label className="field"><span className="label">Email</span>
          <input name="email" type="email" autoComplete="username" required autoFocus /></label>
        <label className="field"><span className="label">{t('Password', 'Mật khẩu')}</span>
          <input name="password" type="password" autoComplete="current-password" required maxLength={128} /></label>
        {problem && <div role="alert" className="notice notice-error">{problem}</div>}
        <button className="button button-large button-primary" type="submit" disabled={busy}>
          {busy ? t('Signing in…', 'Đang đăng nhập…') : t('Sign in', 'Đăng nhập')}</button>
        <p className="note">{t('No account yet? Ask your administrator to create one.', 'Chưa có tài khoản? Hãy nhờ quản trị viên tạo giúp.')}</p>
      </form>
      <small className="note">© 2026 N5.2 Security · UTH · {t('Group', 'Nhóm')} 15</small>
    </div>
    <aside className="welcome-story">
      <h2>{t('Is your mobile app keeping customer data safe?', 'Ứng dụng di động của bạn có đang giữ an toàn dữ liệu khách hàng?')}</h2>
      <ol>{steps.map(({ icon: Icon, title, text }) => <li key={title}><span aria-hidden><Icon size={22} /></span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ol>
    </aside>
  </main>;
}
