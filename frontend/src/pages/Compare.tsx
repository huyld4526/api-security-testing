import { useCallback, useState } from 'react';
import { fetchReport, type Finding, type Report, type ReportSummary, type Result } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { headline } from '../lib/plain';
import { useResource, type ReportHistory } from '../lib/resource';
import { Badge, EmptyState, PageHero, ReportPicker, ResourceView, ResultBadge, SectionTitle, Table } from '../ui/kit';

type Change = 'fixed' | 'vulnerable' | 'regression' | 'secure' | 'unknown';

const tone: Record<Change, string> = { fixed: 'n52-pass', vulnerable: 'n52-fail', regression: 'n52-fail', secure: 'n52-pass', unknown: 'n52-skipped' };

function compare(before: Result | undefined, after: Result | undefined): Change {
  if ((before !== 'PASS' && before !== 'FAIL') || (after !== 'PASS' && after !== 'FAIL')) return 'unknown';
  if (before === 'FAIL') return after === 'PASS' ? 'fixed' : 'vulnerable';
  return after === 'FAIL' ? 'regression' : 'secure';
}

export function Compare({ state, reload }: ReportHistory) {
  const { t } = useLanguage();
  return <>
    <PageHero title={t('Before and after', 'Trước và sau khi sửa')} description={t('Compare two checks of the same app to see what changed.', 'So sánh hai lần kiểm tra của cùng một ứng dụng để xem những gì đã thay đổi.')} />
    <div className="n52-wrap n52-stack">
      <ResourceView state={state} reload={reload}>{reports => reports.length
        ? <RunComparison reports={reports} />
        : <section className="n52-card"><EmptyState>{t('There is nothing to compare yet.', 'Chưa có kết quả nào để so sánh.')}</EmptyState></section>}
      </ResourceView>
    </div>
  </>;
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
    <section className="n52-card n52-stack">
      <div className="n52-grid">
        <ReportPicker label={t('Before', 'Trước')} reports={reports} selectedId={baseline?.id ?? ''} onSelect={setBaselineId} />
        <ReportPicker label={t('After', 'Sau')} reports={candidates} selectedId={comparison?.id ?? ''} onSelect={setComparisonId} />
      </div>
      <p className="n52-note">{candidates.length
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
  const missing = <span className="n52-note">{t('Missing', 'Không có')}</span>;
  return <>
    <SectionTitle>{counts.unknown === rows.length ? t('These two checks looked at different things, so they cannot be compared', 'Hai lần này kiểm tra những nội dung khác nhau nên không so sánh được')
      : counts.fixed ? t(`${counts.fixed} fixed`, `Đã sửa được ${counts.fixed} vấn đề`) : t('Nothing was fixed between these checks', 'Chưa có vấn đề nào được sửa giữa hai lần này')}{counts.vulnerable + counts.regression > 0 && t(`, ${counts.vulnerable + counts.regression} left`, `, còn ${counts.vulnerable + counts.regression} vấn đề`)}</SectionTitle>
    <div className="n52-actions n52-center">{(Object.keys(counts) as Change[]).filter(change => counts[change]).map(change => <Badge tone={tone[change]} key={change}>{labels[change]}: {counts[change]}</Badge>)}</div>
    <p className="n52-note n52-center">{before.target_name} · {before.version_label} → {after.version_label}</p>
    {!rows.length ? <EmptyState>{t('Neither check contains anything.', 'Cả hai lần kiểm tra đều trống.')}</EmptyState>
      : <Table head={[t('What was checked', 'Nội dung'), t('Before', 'Trước'), t('After', 'Sau'), t('Change', 'Thay đổi')]}>
        {rows.map(({ finding, baseline, comparison, change }) => <tr key={finding.fingerprint}>
          <td><strong>{headline({ ...finding, result: comparison ?? baseline! }, t)}</strong><small><code>{finding.method} {finding.endpoint}</code></small></td>
          <td data-label={t('Before', 'Trước')}>{baseline ? <ResultBadge result={baseline} /> : missing}</td>
          <td data-label={t('After', 'Sau')}>{comparison ? <ResultBadge result={comparison} /> : missing}</td>
          <td data-label={t('Change', 'Thay đổi')}><Badge tone={tone[change]}>{labels[change]}</Badge></td>
        </tr>)}
      </Table>}
  </>;
}
