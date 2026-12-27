import type { ReactNode } from 'react';
import { FileUp, History, ListTree, LockKeyhole, Shuffle, Users } from 'lucide-react';
import { hasRole, type Role } from '../../lib/api';
import { useLanguage } from '../../lib/i18n';
import type { ReportHistory } from '../../lib/resource';
import { go, link } from '../../lib/route';
import { useUser } from '../../lib/session';
import { PageHero } from '../../ui/kit';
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
    { id: 'scopes', icon: LockKeyhole, title: t('Permissions', 'Quyền kiểm tra'), text: t('A test run can only start inside a scope that another person approved and that has not expired.', 'Chỉ được chạy kiểm thử trong phạm vi do người khác duyệt và còn hiệu lực.') },
    { id: 'runs', icon: History, title: t('Run history', 'Lịch sử chạy'), text: t('Every run, including the ones that did not finish.', 'Mọi lần chạy, kể cả lần chưa hoàn tất.') },
    { id: 'catalog', icon: ListTree, title: t('API catalog', 'Danh mục API'), text: t('OpenAPI files, recorded app traffic and gaps in coverage.', 'Tài liệu OpenAPI, lưu lượng của app và chỗ còn thiếu kiểm tra.') },
    { id: 'import', icon: FileUp, title: t('Import results', 'Nhập kết quả'), text: t('Bring in results from a run that has already finished. The portal does not contact targets.', 'Đưa kết quả của một lần kiểm thử đã xong vào đây. Cổng không kết nối đến mục tiêu.'), role: 'ANALYST' },
    { id: 'kiwi', icon: Shuffle, title: 'Kiwi TCMS', text: t('Send results to test management and read execution statuses back.', 'Gửi kết quả sang hệ thống quản lý kiểm thử và đọc lại trạng thái.') },
    { id: 'admin', icon: Users, title: t('Accounts and activity', 'Tài khoản và nhật ký'), text: t('Viewers read, analysts also import and request scopes, administrators also approve scopes and manage accounts.', 'VIEWER chỉ xem; ANALYST được nhập báo cáo và yêu cầu phạm vi; ADMIN được duyệt phạm vi và quản lý tài khoản.'), role: 'ADMIN' },
  ];
  const visible = tools.filter(item => !item.role || hasRole(role, item.role));
  const current = visible.find(item => item.id === tool);
  const page = (content: ReactNode) => <div className="n52-wrap n52-stack">{content}</div>;
  if (!current) return <>
    <PageHero title={t('Expert tools', 'Công cụ chuyên gia')} description={t('For the security team. You do not need these to read results.', 'Dành cho đội bảo mật. Bạn không cần các mục này để xem kết quả.')} />
    {page(<div className="hCzTPW_card_container">{visible.map(({ id: name, icon: Icon, title, text }) => <a key={name} className="hCzTPW_card n52-tool" href={link('tools', name)}>
      <span className="hCzTPW_icon" aria-hidden><Icon size={30} /></span>
      <span className="n52-choice-text"><span className="hCzTPW_title">{title}</span><span className="n52-note">{text}</span></span></a>)}</div>)}
  </>;

  const data = reports.state.status === 'ready' ? reports.state.data : [];
  return <>
    <PageHero title={current.title} description={current.text} above={<a className="XZwAfW_note n52-back" href={link('tools')}>← {t('Expert tools', 'Công cụ chuyên gia')}</a>} />
    {page(<>
      {current.id === 'scopes' && <Scopes />}
      {current.id === 'runs' && <Runs onFinished={reports.reload} />}
      {current.id === 'catalog' && <ApiCatalog />}
      {current.id === 'import' && <ReportImport onImported={report => { reports.reload(); go('results', report); }} />}
      {current.id === 'kiwi' && <Kiwi {...reports} selectedId={(data.find(report => report.id === id) ?? data[0])?.id ?? ''} onSelect={report => go('tools', 'kiwi', report)} />}
      {current.id === 'admin' && <Admin />}
    </>)}
  </>;
}
