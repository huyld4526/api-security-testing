import { useCallback, useState } from 'react';
import { fetchReport, type Finding, type Report, type ReportSummary, type Result } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { headline } from '../lib/plain';
import { EmptyState, PageHeading, ReportPicker, ResourceView, ResultBadge, useResource, type ReportHistory } from '../components/ReportUI';

type Change = 'fixed' | 'vulnerable' | 'regression' | 'secure' | 'unknown';

function compare(before: Result | undefined, after: Result | undefined): Change {
  if ((before !== 'PASS' && before !== 'FAIL') || (after !== 'PASS' && after !== 'FAIL')) return 'unknown';
  if (before === 'FAIL') return after === 'PASS' ? 'fixed' : 'vulnerable';
  return after === 'FAIL' ? 'regression' : 'secure';
}

export function Compare({ state, reload }: ReportHistory) {
  const { t } = useLanguage();
  return <div className="page">
    <PageHeading title={t('Before and after', 'Trước và sau khi sửa')}
      description={t('Compare two checks of the same app to see what really got fixed.', 'So hai lần kiểm tra của cùng một ứng dụng để biết đã sửa được những gì.')} />
    <ResourceView state={state} reload={reload}>{reports => reports.length
      ? <RunComparison reports={reports} />
      : <section className="card"><EmptyState>{t('There is nothing to compare yet.', 'Chưa có kết quả nào để so sánh.')}</EmptyState></section>}
    </ResourceView>
  </div>;
}

function RunComparison({ reports }: { reports: ReportSummary[] }) {
  const { t } = useLanguage();
  // Reports come newest first. Start from the newest that has a likely match: the same number
  // of checks usually means the same kind of check.
  const matches = (report: ReportSummary) => reports.find(other => other.target_id === report.target_id && other.id !== report.id && other.total === report.total);
  const real = reports.filter(report => report.source !== 'seed');
  const selected = real.find(matches) ?? real[0] ?? reports[0];
  const partner = matches(selected) ?? reports.find(report => report.target_id === selected.target_id && report.id !== selected.id);
  const initialBaseline = partner && Date.parse(partner.finished_at ?? partner.created_at) <= Date.parse(selected.finished_at ?? selected.created_at) ? partner : selected;
  const [baselineId, setBaselineId] = useState(initialBaseline.id);
  const [comparisonId, setComparisonId] = useState(initialBaseline === selected ? partner?.id ?? '' : selected.id);
  const baseline = reports.find(report => report.id === baselineId);
  const candidates = reports.filter(report => report.target_id === baseline?.target_id && report.id !== baselineId);
  const comparison = candidates.find(report => report.id === comparisonId);
  return <>
    <section className="card card-body stack">
      <div className="grid">
        <ReportPicker label={t('Before', 'Trước')} reports={reports} selectedId={baseline?.id ?? ''} onSelect={setBaselineId} />
        <ReportPicker label={t('After', 'Sau')} reports={candidates} selectedId={comparison?.id ?? ''} onSelect={setComparisonId} />
      </div>
      <p className="note">{candidates.length
        ? t('Only things checked both times with a clear answer are compared.', 'Chỉ so những nội dung được kiểm tra ở cả hai lần và có kết luận rõ ràng.')
        : t('This app needs one more check before it can be compared.', 'Ứng dụng này cần thêm một lần kiểm tra nữa để so sánh.')}</p>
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
    fixed: t('Fixed', 'Đã khắc phục'), vulnerable: t('Still to fix', 'Vẫn cần sửa'),
    regression: t('New problem', 'Mới phát sinh'), secure: t('Still good', 'Vẫn tốt'),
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
  const missing = <span className="note">{t('Missing', 'Không có')}</span>;
  return <>
    <section className={`hero hero-${counts.regression || counts.vulnerable ? 'bad' : counts.fixed || counts.secure ? 'good' : 'open'}`}><div className="hero-text">
      <h2>{counts.unknown === rows.length ? t('These two checks looked at different things, so they cannot be compared', 'Hai lần này kiểm tra những nội dung khác nhau nên không so sánh được')
        : counts.fixed ? t(`${counts.fixed} fixed`, `Đã sửa được ${counts.fixed} vấn đề`) : t('Nothing was fixed between these checks', 'Chưa có vấn đề nào được sửa giữa hai lần này')}{counts.vulnerable + counts.regression > 0 && t(`, ${counts.vulnerable + counts.regression} left`, `, còn ${counts.vulnerable + counts.regression} vấn đề`)}</h2>
      <div className="counts">{(Object.keys(counts) as Change[]).filter(change => counts[change]).map(change => <span className={`badge diff-${change}`} key={change}>{labels[change]}: {counts[change]}</span>)}</div>
    </div></section>
    <section className="card">
      <div className="card-head"><div><h2>{t('Item by item', 'Chi tiết từng nội dung')}</h2><p>{before.target_name} · {before.version_label} → {after.version_label}</p></div></div>
      {!rows.length ? <EmptyState>{t('Neither check contains anything.', 'Cả hai lần kiểm tra đều trống.')}</EmptyState> : <div className="table-wrap"><table className="table">
        <thead><tr>
          <th scope="col">{t('What was checked', 'Nội dung')}</th>
          <th scope="col">{t('Before', 'Trước')}</th><th scope="col">{t('After', 'Sau')}</th><th scope="col">{t('Change', 'Thay đổi')}</th>
        </tr></thead>
        <tbody>{rows.map(({ finding, baseline, comparison, change }) => <tr key={finding.fingerprint}>
          <td><strong>{headline({ ...finding, result: comparison ?? baseline! }, t)}</strong><small><code>{finding.method} {finding.endpoint}</code></small></td>
          <td>{baseline ? <ResultBadge result={baseline} /> : missing}</td><td>{comparison ? <ResultBadge result={comparison} /> : missing}</td>
          <td><span className={`badge diff-${change}`}>{labels[change]}</span></td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </>;
}
