import { Fragment, useCallback, useState } from 'react';
import { categories, explainFinding, exportUrl, fetchReport, results, severities, type Finding, type Report } from '../lib/api';
import { ProviderPicker } from '../components/ProviderPicker';
import { useCan } from '../lib/session';
import { useLanguage } from '../lib/i18n';
import { EmptyState, PageHeading, reportDate, ResourceView, ResultBadge, RequestError, SelectedReport, SeverityBadge, SourceBadge, useResource, type ReportSelection } from '../components/ReportUI';

function exportFindings(findings: Finding[], format: 'json' | 'csv') {
  const rows = findings.map(({ id, rule_id, title, method, endpoint, category, severity, result, expected_result, actual_result, remediation }) => ({
    id, rule_id: rule_id ?? '', title, method, endpoint: endpoint.split(/[?#]/, 1)[0], category, severity, result,
    expected_result, actual_result, remediation: remediation ?? '',
  }));
  const csvCell = (value: string) => `"${(/^[\s\u0000-\u001f]*[=+\-@]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
  const content = format === 'json' ? JSON.stringify(rows, null, 2) : [
    'id,rule_id,title,method,endpoint,category,severity,result,expected_result,actual_result,remediation',
    ...rows.map(row => Object.values(row).map(csvCell).join(',')),
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([content], { type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `findings.${format}`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function Findings(props: ReportSelection) {
  const { t } = useLanguage();
  return <div className="flow-page">
    <PageHeading section={t('FINDINGS', 'PHÁT HIỆN')}
      title={t('Report findings', 'Phát hiện trong báo cáo')}
      description={t('Inspect the results and evidence stored with a completed report.', 'Xem kết quả và bằng chứng được lưu cùng báo cáo đã hoàn tất.')} />
    <SelectedReport {...props}>{selected => <ReportFindings key={selected.id} id={selected.id} />}</SelectedReport>
  </div>;
}

function ReportFindings({ id }: { id: string }) {
  const load = useCallback((signal: AbortSignal) => fetchReport(id, signal), [id]);
  const { state, setState, reload } = useResource(load);
  return <ResourceView state={state} reload={reload}>{report => <FindingsTable report={report} onChange={data => setState({ status: 'ready', data })} />}</ResourceView>;
}

function FindingsTable({ report, onChange }: { report: Report; onChange: (report: Report) => void }) {
  const { lang, t } = useLanguage();
  const [severity, setSeverity] = useState('');
  const [category, setCategory] = useState('');
  const [result, setResult] = useState('');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const needle = query.trim().toLowerCase();
  const visible = report.findings.filter(finding =>
    (!severity || severity === finding.severity) && (!category || category === finding.category) &&
    (!result || result === finding.result) && (!needle || `${finding.rule_id ?? ''} ${finding.title} ${finding.method} ${finding.endpoint}`.toLowerCase().includes(needle)),
  );

  return <section className="flow-card">
    <div className="flow-card-head">
      <div><h2>{report.target_name} · {report.version_label}</h2>
        <p>{report.application_type} · {reportDate(report, lang)} · {report.total} {t('checks', 'mục kiểm tra')}</p>
        {report.source_run_id && <p>{t('Source run', 'Lần chạy nguồn')}: {report.source_run_id} · {report.started_at} → {report.finished_at}</p>}
      </div>
      <div className="report-actions">
        <SourceBadge source={report.source} />
        <a className="report-button" href={exportUrl(report.id, 'html', lang)} download>{t('Report (HTML/PDF)', 'Báo cáo (HTML/PDF)')}</a>
        <a className="report-button" href={exportUrl(report.id, 'sarif', lang)} download>SARIF</a>
      </div>
    </div>
    {!report.findings.length ? <EmptyState>{t('This report has no findings.', 'Báo cáo này không có phát hiện nào.')}</EmptyState> : <>
      <div className="flow-filters report-actions">
        <input type="search" aria-label={t('Search findings', 'Tìm kiếm phát hiện')} placeholder={t('Search findings', 'Tìm kiếm phát hiện')} value={query} onChange={event => setQuery(event.target.value)} />
        <select aria-label={t('Filter by severity', 'Lọc theo mức độ')} value={severity} onChange={event => setSeverity(event.target.value)}>
          <option value="">{t('All severities', 'Mọi mức độ')}</option>
          {severities.map(value => <option key={value}>{value}</option>)}
        </select>
        <select aria-label={t('Filter by category', 'Lọc theo danh mục')} value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">{t('All categories', 'Mọi danh mục')}</option>
          {categories.map(value => <option key={value}>{value}</option>)}
        </select>
        <select aria-label={t('Filter by result', 'Lọc theo kết quả')} value={result} onChange={event => setResult(event.target.value)}>
          <option value="">{t('All results', 'Mọi kết quả')}</option>
          {results.map(value => <option key={value}>{value}</option>)}
        </select>
      </div>
      {!visible.length ? <EmptyState>{t('No findings match your filters.', 'Không có phát hiện nào khớp với bộ lọc.')}</EmptyState> : <>
        <div className="flow-table-wrap"><table className="flow-table">
          <thead><tr>
            <th scope="col">{t('Finding', 'Phát hiện')}</th><th scope="col">{t('Category', 'Danh mục')}</th>
            <th scope="col">{t('Severity', 'Mức độ')}</th><th scope="col">{t('Result', 'Kết quả')}</th>
          </tr></thead>
          <tbody>{visible.map(finding => <Fragment key={finding.id}>
            <tr>
              <td><button type="button" className="flow-row-button" aria-expanded={expanded === finding.id} onClick={() => setExpanded(expanded === finding.id ? null : finding.id)}>
                <strong>{finding.title}</strong><small><code>{finding.method} {finding.endpoint}</code></small>
              </button></td>
              <td>{finding.category}</td><td><SeverityBadge severity={finding.severity} /></td><td><ResultBadge result={finding.result} /></td>
            </tr>
            {expanded === finding.id && <tr><td colSpan={4} className="report-details"><FindingDetails finding={finding} reportId={report.id} onChange={onChange} /></td></tr>}
          </Fragment>)}</tbody>
        </table></div>
        <div className="report-section report-actions">
          <span className="report-note">{t('Export visible metadata only (no evidence):', 'Chỉ xuất thông tin đang hiển thị (không kèm bằng chứng):')}</span>
          <button className="report-button" onClick={() => exportFindings(visible, 'json')}>JSON</button>
          <button className="report-button" onClick={() => exportFindings(visible, 'csv')}>CSV</button>
        </div>
      </>}
    </>}
  </section>;
}

function FindingDetails({ finding, reportId, onChange }: { finding: Finding; reportId: string; onChange: (report: Report) => void }) {
  const { lang, t } = useLanguage();
  const canExplain = useCan('ANALYST') && (finding.result === 'FAIL' || finding.result === 'ERROR');
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  async function explain(provider: string, confirmed: boolean) {
    setProblem(null);
    try {
      onChange(await explainFinding(reportId, finding.id, provider, lang, confirmed));
    } catch (error) {
      setProblem({ error });
    }
  }
  return <div className="report-stack">
    {finding.description && <p>{finding.description}</p>}
    <dl className="report-values">
      {finding.rule_id && <><dt>Rule ID</dt><dd>{finding.rule_id}</dd></>}
      {finding.expected_result && <><dt>{t('Expected result', 'Kết quả mong đợi')}</dt><dd>{finding.expected_result}</dd></>}
      {finding.actual_result && <><dt>{t('Actual result', 'Kết quả thực tế')}</dt><dd>{finding.actual_result}</dd></>}
      {finding.remediation && <><dt>{t('Remediation', 'Khắc phục')}</dt><dd>{finding.remediation}</dd></>}
    </dl>
    {finding.explanation && <section className="flow-request report-stack">
      <h4>{t('AI explanation', 'AI giải thích')} · {finding.explanation.model}{finding.explanation.external && ` · ${t('external', 'bên ngoài')}`}</h4>
      <p>{finding.explanation.explanation}</p>
      <p>{t('Impact', 'Ảnh hưởng')}: {finding.explanation.impact}</p>
      <ol>{finding.explanation.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
      <p className="report-note">{t('Advice from a language model. Verify before changing code.', 'Gợi ý của mô hình ngôn ngữ. Hãy kiểm chứng trước khi sửa mã.')}</p>
    </section>}
    {canExplain && <ProviderPicker action={finding.explanation ? t('Explain again', 'Giải thích lại') : t('Explain with AI', 'AI giải thích và cách sửa')} busyLabel={t('Writing… about a minute', 'Đang viết… khoảng một phút')}
      sent={t('I am allowed to send the method, path, category and outcome of this check to this service outside this machine.', 'Tôi được phép gửi phương thức, đường dẫn, loại lỗi và kết quả của mục này tới dịch vụ bên ngoài máy này.')}
      localNote={t('Runs on this machine; nothing leaves it.', 'Chạy trên máy này, không gửi gì ra ngoài.')} onRun={explain} />}
    {problem && <RequestError error={problem.error} />}
    <h3>{t('Stored evidence', 'Bằng chứng đã lưu')}</h3>
    {!finding.evidence.length && <p className="report-note">{t('No evidence was stored for this finding.', 'Không có bằng chứng được lưu cho phát hiện này.')}</p>}
    {finding.evidence.map((item, index) => <section key={index} className="flow-request">
      <h4>{item.actor}</h4>
      {item.request && <><div className="flow-code-label">{t('Request', 'Yêu cầu')}</div><pre>{item.request}</pre></>}
      {item.response && <><div className="flow-code-label">{t('Response', 'Phản hồi')}</div><pre>{item.response}</pre></>}
    </section>)}
  </div>;
}
