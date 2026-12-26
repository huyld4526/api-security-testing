import { ArrowLeft, FileUp, History, ListTree, LockKeyhole, Shuffle, Users } from 'lucide-react';
import { hasRole, type Role } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { go, link } from '../lib/route';
import { useUser } from '../lib/session';
import { PageHeading, type ReportHistory } from '../components/ReportUI';
import { Admin } from './Admin';
import { ApiCatalog } from './ApiCatalog';
import { Kiwi } from './Kiwi';
import { ReportImport } from './ReportImport';
import { Runs } from './Runs';
import { Scopes } from './Scopes';

// Everything a customer does not need day to day.
export function Tools({ tool, id, reports }: { tool: string; id: string; reports: ReportHistory }) {
  const { t } = useLanguage();
  const { role } = useUser();
  const tools: { id: string; icon: typeof Users; title: string; text: string; role?: Role }[] = [
    { id: 'scopes', icon: LockKeyhole, title: t('Permissions', 'Quyền kiểm tra'), text: t('Requests waiting for approval, and what each one allows.', 'Các yêu cầu chờ duyệt và nội dung được phép.') },
    { id: 'runs', icon: History, title: t('Run history', 'Lịch sử chạy'), text: t('Every run, including the ones that did not finish.', 'Mọi lần chạy, kể cả lần chưa hoàn tất.') },
    { id: 'catalog', icon: ListTree, title: t('API catalog', 'Danh mục API'), text: t('OpenAPI files, recorded app traffic and gaps in coverage.', 'Tài liệu OpenAPI, lưu lượng của app và chỗ còn thiếu kiểm tra.') },
    { id: 'import', icon: FileUp, title: t('Import results', 'Nhập kết quả'), text: t('Bring in results from another tool.', 'Đưa kết quả từ công cụ khác vào đây.'), role: 'ANALYST' },
    { id: 'kiwi', icon: Shuffle, title: 'Kiwi TCMS', text: t('Send results to test management.', 'Gửi kết quả sang hệ thống quản lý kiểm thử.') },
    { id: 'admin', icon: Users, title: t('Accounts and activity', 'Tài khoản và nhật ký'), text: t('Who can do what, and what has been done.', 'Ai được làm gì và đã làm gì.'), role: 'ADMIN' },
  ];
  const visible = tools.filter(item => !item.role || hasRole(role, item.role));
  const current = visible.find(item => item.id === tool)?.id;
  if (!current) return <div className="page">
    <PageHeading title={t('Expert tools', 'Công cụ chuyên gia')} description={t('For the security team. You do not need these to read results.', 'Dành cho đội bảo mật. Bạn không cần các mục này để xem kết quả.')} />
    <div className="choices">{visible.map(({ id: name, icon: Icon, title, text }) => <a key={name} className="card choice" href={link('tools', name)}>
      <span className="choice-icon" aria-hidden><Icon size={22} /></span><strong>{title}</strong><span>{text}</span></a>)}</div>
  </div>;

  const data = reports.state.status === 'ready' ? reports.state.data : [];
  return <>
    <a className="link back" href={link('tools')}><ArrowLeft size={16} aria-hidden />{t('Expert tools', 'Công cụ chuyên gia')}</a>
    {current === 'scopes' && <Scopes />}
    {current === 'runs' && <Runs onFinished={reports.reload} />}
    {current === 'catalog' && <ApiCatalog />}
    {current === 'import' && <ReportImport onImported={report => { reports.reload(); go('results', report); }} />}
    {current === 'kiwi' && <Kiwi {...reports} selectedId={(data.find(report => report.id === id) ?? data[0])?.id ?? ''} onSelect={report => go('tools', 'kiwi', report)} />}
    {current === 'admin' && <Admin />}
  </>;
}
