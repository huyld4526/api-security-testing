import { useCallback, useState } from 'react';
import { fetchReport, type Finding, type Report, type ReportSummary, type Result } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { EmptyState, PageHeading, ReportPicker, ResourceView, ResultBadge, useResource, type ReportHistory } from '../components/ReportUI';

type Change = 'fixed' | 'vulnerable' | 'regression' | 'secure' | 'unknown';

function compare(before: Result | undefined, after: Result | undefined): Change {
  if ((before !== 'PASS' && before !== 'FAIL') || (after !== 'PASS' && after !== 'FAIL')) return 'unknown';
  if (before === 'FAIL') return after === 'PASS' ? 'fixed' : 'vulnerable';
  return after === 'FAIL' ? 'regression' : 'secure';
}

export function Retest({ state, reload, selectedId }: ReportHistory & { selectedId: string }) {
  const { t } = useLanguage();
  return <div className="flow-page">
    <PageHeading section={t('RE-TEST', 'KIỂM THỬ LẠI')}
      title={t('Re-test comparison', 'So sánh kiểm thử lại')}
      description={t('Compare two completed reports for the same target to track what changed.', 'So sánh hai báo cáo đã hoàn tất của cùng một mục tiêu để theo dõi các thay đổi.')} />
    <ResourceView state={state} reload={reload}>{reports => reports.length
      ? <RunComparison reports={reports} selectedId={selectedId} />
      : <section className="flow-card"><EmptyState>{t('No saved reports to compare.', 'Chưa có báo cáo đã lưu để so sánh.')}</EmptyState></section>}
    </ResourceView>
  </div>;
}

function RunComparison({ reports, selectedId }: { reports: ReportSummary[]; selectedId: string }) {
  const { t } = useLanguage();
  const selected = reports.find(report => report.id === selectedId) ?? reports[0];
  const partner = reports.find(report => report.target_id === selected.target_id && report.id !== selected.id);
  const initialBaseline = partner && Date.parse(partner.finished_at ?? partner.created_at) <= Date.parse(selected.finished_at ?? selected.created_at) ? partner : selected;
  const [baselineId, setBaselineId] = useState(initialBaseline.id);
  const [comparisonId, setComparisonId] = useState(initialBaseline === selected ? partner?.id ?? '' : selected.id);
  const baseline = reports.find(report => report.id === baselineId);
  const candidates = reports.filter(report => report.target_id === baseline?.target_id && report.id !== baselineId);
  const comparison = candidates.find(report => report.id === comparisonId);
  return <>
    <section className="flow-card report-section report-stack">
      <div className="report-grid">
        <ReportPicker label={t('Baseline report', 'Báo cáo gốc')} reports={reports} selectedId={baseline?.id ?? ''} onSelect={setBaselineId} />
        <ReportPicker label={t('Comparison report', 'Báo cáo so sánh')} reports={candidates} selectedId={comparison?.id ?? ''} onSelect={setComparisonId} />
      </div>
      <p className="report-note">{candidates.length
        ? t('Checks match by fingerprint. Missing checks, errors and skipped checks are not comparable.', 'Các mục kiểm tra được ghép theo dấu vân tay. Các mục bị thiếu, bị lỗi hoặc bị bỏ qua không thể so sánh.')
        : t('The baseline target needs another saved report before it can be compared.', 'Mục tiêu gốc cần thêm một báo cáo đã lưu trước khi có thể so sánh.')}</p>
    </section>
    {baseline && comparison && <ReportDiff key={`${baseline.id}:${comparison.id}`} beforeId={baseline.id} afterId={comparison.id} />}
  </>;
}

function ReportDiff({ beforeId, afterId }: { beforeId: string; afterId: string }) {
  const load = useCallback((signal: AbortSignal) => Promise.all([fetchReport(beforeId, signal), fetchReport(afterId, signal)]), [beforeId, afterId]);
  const { state, reload } = useResource(load);
  return <ResourceView state={state} reload={reload}>{([before, after]) => <DiffTable before={before} after={after} />}</ResourceView>;
}

function DiffTable({ before, after }: { before: Report; after: Report }) {
  const { t } = useLanguage();
  const labels: Record<Change, string> = {
    fixed: t('Fixed', 'Đã khắc phục'), vulnerable: t('Still failing', 'Vẫn không đạt'),
    regression: t('Regression', 'Tái phát'), secure: t('Still passing', 'Vẫn đạt'),
    unknown: t('Not comparable', 'Không thể so sánh'),
  };
  const counts: Record<Change, number> = { fixed: 0, vulnerable: 0, regression: 0, secure: 0, unknown: 0 };
  const unmatched = new Map<string, Finding>();
  for (const finding of after.findings) unmatched.set(finding.fingerprint, finding);
  const rows: { finding: Finding; baseline?: Result; comparison?: Result; change: Change }[] = [];
  for (const finding of before.findings) {
    const match = unmatched.get(finding.fingerprint);
    const change = compare(finding.result, match?.result);
    counts[change]++;
    rows.push({ finding, baseline: finding.result, comparison: match?.result, change });
    unmatched.delete(finding.fingerprint);
  }
  for (const finding of unmatched.values()) {
    counts.unknown++;
    rows.push({ finding, comparison: finding.result, change: 'unknown' });
  }
  const missing = <span className="report-note">{t('Missing', 'Không có')}</span>;
  return <>
    <div className="report-grid">{(Object.keys(counts) as Change[]).map(change => <div className="flow-summary" key={change}>
      <div className="flow-summary-label">{labels[change]}</div><strong>{counts[change]}</strong>
    </div>)}</div>
    <section className="flow-card">
      <div className="flow-card-head"><div><h2>{t('Finding comparison', 'So sánh phát hiện')}</h2><p>{before.target_name} · {before.version_label} → {after.version_label}</p></div></div>
      {!rows.length ? <EmptyState>{t('Neither report contains findings.', 'Cả hai báo cáo đều không có phát hiện nào.')}</EmptyState> : <div className="flow-table-wrap"><table className="flow-table">
        <thead><tr>
          <th scope="col">{t('Finding', 'Phát hiện')}</th><th scope="col">{t('Category', 'Danh mục')}</th>
          <th scope="col">{t('Baseline', 'Lần gốc')}</th><th scope="col">{t('Comparison', 'Lần so sánh')}</th><th scope="col">{t('Change', 'Thay đổi')}</th>
        </tr></thead>
        <tbody>{rows.map(({ finding, baseline, comparison, change }) => <tr key={finding.fingerprint}>
          <td><strong>{finding.title}</strong><small><code>{finding.method} {finding.endpoint}</code></small></td>
          <td>{finding.category}</td><td>{baseline ? <ResultBadge result={baseline} /> : missing}</td><td>{comparison ? <ResultBadge result={comparison} /> : missing}</td>
          <td><span className={`flow-diff diff-${change}`}>{labels[change]}</span></td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </>;
}
