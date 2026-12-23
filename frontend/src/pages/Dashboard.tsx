import { ArrowRight, CheckCircle2, ClipboardList, FileUp, ShieldAlert } from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { useCan } from '../lib/session';
import { EmptyState, PageHeading, reportDate, ResourceView, SourceBadge, type ReportHistory } from '../components/ReportUI';

export function Dashboard({ state, reload, onImport, onOpenReport }: ReportHistory & {
  onImport: () => void;
  onOpenReport: (id: string) => void;
}) {
  const { lang, t } = useLanguage();
  const canImport = useCan('ANALYST');
  return <div className="flow-page">
    <PageHeading section={t('OVERVIEW', 'TỔNG QUAN')}
      title={t('Security report overview', 'Tổng quan báo cáo bảo mật')}
      description={t('Review completed security checks, compare reports and sync them to Kiwi TCMS.', 'Xem các kiểm tra bảo mật đã hoàn tất, so sánh báo cáo và đồng bộ với Kiwi TCMS.')}
      action={canImport && <button className="report-button report-button-primary" onClick={onImport}><FileUp size={16} />{t('Import report', 'Nhập báo cáo')}</button>} />
    <ResourceView state={state} reload={reload}>{reports => {
      if (!reports.length) return <section className="flow-card"><EmptyState>{t('No saved reports yet. Import a completed report to build your history.', 'Chưa có báo cáo đã lưu. Hãy nhập một báo cáo đã hoàn tất để tạo lịch sử.')}</EmptyState></section>;
      let passed = 0;
      let failed = 0;
      for (const report of reports) { passed += report.passed; failed += report.failed; }
      return <>
        <div className="report-grid">
          <div className="flow-summary"><div className="flow-summary-icon"><ClipboardList size={18} /></div><div className="flow-summary-label">{t('Saved reports', 'Báo cáo đã lưu')}</div><strong>{reports.length}</strong></div>
          <div className="flow-summary"><div className="flow-summary-icon summary-fixed"><CheckCircle2 size={18} /></div><div className="flow-summary-label">{t('Passed checks', 'Kiểm tra đạt')}</div><strong>{passed}</strong></div>
          <div className="flow-summary"><div className="flow-summary-icon summary-vulnerable"><ShieldAlert size={18} /></div><div className="flow-summary-label">{t('Failed checks', 'Kiểm tra không đạt')}</div><strong>{failed}</strong></div>
        </div>
        <section className="flow-card">
          <div className="flow-card-head">
            <div><h2>{t('Report history', 'Lịch sử báo cáo')}</h2><p>{t('Completed runs stored in the database.', 'Các lần kiểm thử đã hoàn tất được lưu trong cơ sở dữ liệu.')}</p></div>
            <button className="report-button" onClick={reload}>{t('Refresh history', 'Làm mới lịch sử')}</button>
          </div>
          <div className="flow-table-wrap"><table className="flow-table">
            <thead><tr>
              <th scope="col">{t('Target and version', 'Mục tiêu và phiên bản')}</th>
              <th scope="col">{t('Finished / saved at', 'Hoàn tất / lưu lúc')}</th>
              <th scope="col">{t('Source', 'Nguồn')}</th>
              <th scope="col">{t('Passed', 'Đạt')}</th>
              <th scope="col">{t('Failed', 'Không đạt')}</th>
              <th scope="col">{t('Total checks', 'Tổng lượt kiểm tra')}</th>
              <th scope="col">{t('Findings', 'Phát hiện')}</th>
            </tr></thead>
            <tbody>{reports.map(report => <tr key={report.id}>
              <td><strong>{report.target_name} · {report.version_label}</strong><small>{report.application_type} · {report.id.slice(0, 8)}</small></td>
              <td><time dateTime={report.finished_at ?? report.created_at}>{reportDate(report, lang)}</time></td>
              <td><SourceBadge source={report.source} /></td><td>{report.passed}</td><td>{report.failed}</td><td>{report.total}</td>
              <td><button className="report-button" onClick={() => onOpenReport(report.id)} aria-label={`${t('Open report', 'Mở báo cáo')} ${report.target_name} ${report.version_label} (${report.id.slice(0, 8)})`}>
                {t('Open', 'Mở')} <ArrowRight size={14} />
              </button></td>
            </tr>)}</tbody>
          </table></div>
        </section>
      </>;
    }}</ResourceView>
  </div>;
}
