import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { explainFinding, exportUrl, fetchReport, type Finding, type Report, type Result } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { noteText } from '../../../shared/apiAccess.ts';
import { zapLabel } from '../../../shared/zap.ts';
import { bySeverity, headline, plain } from '../lib/plain';
import { reportDate, useResource, type ReportHistory } from '../lib/resource';
import { go, link } from '../lib/route';
import { useCan } from '../lib/session';
import { Badge, EmptyState, Modal, PageHero, RequestError, ResourceView, ResultBadge, SelectedReport, SeverityBadge, Table, Tabs } from '../ui/kit';
import { AgentPrompt } from '../ui/AgentPrompt';
import { ProviderPicker } from '../ui/ProviderPicker';

function exportFindings(findings: Finding[], format: 'json' | 'csv') {
  const rows = findings.map(({ id, rule_id, title, method, endpoint, category, severity, result, expected_result, actual_result, remediation }) => ({
    id, rule_id: rule_id ?? '', title, method, endpoint: endpoint.split(/[?#]/, 1)[0], category, severity, result,
    expected_result, actual_result, remediation: remediation ?? '',
  }));
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const csvCell = (value: string) => `"${(/^[\s\u0000-\u001f]*[=+\-@]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
  const content = format === 'json' ? JSON.stringify(rows, null, 2) : [
    'id,rule_id,title,method,endpoint,category,severity,result,expected_result,actual_result,remediation',
    ...rows.map(row => Object.values(row).map(csvCell).join(',')),
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([content], { type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `findings.${format}`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function Results({ reports, reportId, findingId }: { reports: ReportHistory; reportId: string; findingId: string }) {
  const { t } = useLanguage();
  const data = reports.state.status === 'ready' ? reports.state.data : [];
  const selectedId = (data.find(report => report.id === reportId) ?? data.find(report => report.source !== 'seed') ?? data[0])?.id ?? '';
  return <>
    <PageHero title={t('Results', 'Kết quả kiểm tra')} description={t('Review the findings, their impact and what to fix first.', 'Xem từng vấn đề, mức độ ảnh hưởng và cách khắc phục.')} />
    <div className="n52-wrap n52-stack">
      <SelectedReport {...reports} selectedId={selectedId} onSelect={id => go('results', id)}>
        {selected => <ReportFindings key={selected.id} id={selected.id} findingId={findingId} />}</SelectedReport>
    </div>
  </>;
}

function ReportFindings({ id, findingId }: { id: string; findingId: string }) {
  const load = useCallback((signal: AbortSignal) => fetchReport(id, signal), [id]);
  const { state, setState, reload } = useResource(load);
  return <ResourceView state={state} reload={reload}>{report => {
    const finding = report.findings.find(item => item.id === findingId);
    return <>
      <FindingList report={report} />
      {finding && <FindingPanel key={finding.id} finding={finding} report={report} onChange={data => setState({ status: 'ready', data })} />}
    </>;
  }}</ResourceView>;
}

function FindingList({ report }: { report: Report }) {
  const { lang, t } = useLanguage();
  const [tab, setTab] = useState<Result | 'ALL'>(report.failed ? 'FAIL' : 'ALL');
  const [query, setQuery] = useState('');
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => { if (!menu.current!.contains(event.target as Node)) menu.current!.open = false; };
    window.addEventListener('pointerdown', closeOutside);
    return () => window.removeEventListener('pointerdown', closeOutside);
  }, []);
  const count = (result: Result) => report.findings.filter(finding => finding.result === result).length;
  const zap = report.findings.some(item => zapLabel(item.rule_id, t));
  const tabs = ([
    { id: 'FAIL', label: t('To fix', 'Cần sửa'), count: count('FAIL') }, { id: 'PASS', label: t('Passed', 'Đạt'), count: count('PASS') },
    { id: 'ERROR', label: t('Unclear', 'Chưa rõ'), count: count('ERROR') }, { id: 'SKIPPED', label: t('Not checked', 'Chưa kiểm tra'), count: count('SKIPPED') },
    { id: 'ALL', label: t('All', 'Tất cả'), count: report.findings.length },
  ] as const).filter(item => item.count || item.id === 'FAIL' || item.id === 'ALL');
  const needle = query.trim().toLowerCase();
  const visible = report.findings.filter(finding => (tab === 'ALL' || finding.result === tab) &&
    (!needle || `${headline(finding, t)} ${plain(finding, t).topic} ${finding.category} ${finding.rule_id ?? ''} ${finding.title} ${finding.method} ${finding.endpoint}`.toLowerCase().includes(needle)))
    .sort((a, b) => Number(b.result === 'FAIL') - Number(a.result === 'FAIL') || bySeverity(a, b));

  return <section className="n52-stack">
    <div className="n52-card n52-head">
      <div><h2 className="n52-title">{report.target_name} {report.version_label}{report.source === 'seed' && <> <Badge>{t('Sample data', 'Dữ liệu mẫu')}</Badge></>}{zap && <> <Badge>ZAP</Badge></>}</h2>
        <p className="n52-note">{reportDate(report, lang)} · {zap
          ? t(`${report.total} items · ${report.failed} to fix · ${count('ERROR')} unclear`, `${report.total} mục · ${report.failed} cần sửa · ${count('ERROR')} chưa rõ`)
          : t(`${report.passed} of ${report.total} checks passed`, `đạt ${report.passed}/${report.total} nội dung`)}</p></div>
      <details ref={menu} className="n52-dropdown"><summary className="n52-btn">{t('Download', 'Tải về')} ▾</summary>
        <div className="n52-menu-list">
          <a href={exportUrl(report.id, 'html', lang)} download>{t('Report to read or print', 'Báo cáo để đọc hoặc in')}<small>HTML</small></a>
          <a href={exportUrl(report.id, 'sarif', lang)} download>{t('For security tools', 'Cho công cụ bảo mật')}<small>SARIF</small></a>
          <button type="button" onClick={() => exportFindings(visible, 'csv')}>{t('Visible items, spreadsheet', 'Mục đang hiện, bảng tính')}<small>CSV</small></button>
          <button type="button" onClick={() => exportFindings(visible, 'json')}>{t('Visible items, raw data', 'Mục đang hiện, dữ liệu thô')}<small>JSON</small></button>
        </div></details>
    </div>
    <Tabs label={t('Filter by result', 'Lọc theo kết quả')} value={tab} onChange={setTab}
      options={tabs.map(item => ({ id: item.id, label: <>{item.label} <span className="n52-count">{item.count}</span></> }))} />
    <input type="search" className="n52-search" aria-label={t('Search', 'Tìm kiếm')} placeholder={t('Search…', 'Tìm kiếm…')} value={query} onChange={event => setQuery(event.target.value)} />
    {!visible.length ? <EmptyState>{tab === 'FAIL' && !needle ? t('Nothing to fix in this check.', 'Lần kiểm tra này không có gì cần sửa.') : t('Nothing matches.', 'Không có mục nào phù hợp.')}</EmptyState>
      : <Table head={[t('What was checked', 'Nội dung'), t('Result', 'Kết quả'), t('Severity', 'Mức độ'), '']}>
        {visible.map(finding => <tr key={finding.id}>
          <td><strong>{headline(finding, t)}</strong><small><code>{finding.method} {finding.endpoint}</code></small>
            {finding.explanation && <Badge tone="n52-low"><Sparkles size={13} aria-hidden />{t('Explained', 'Đã giải thích')}</Badge>}</td>
          <td data-label={t('Result', 'Kết quả')}><ResultBadge result={finding.result} /></td>
          <td data-label={t('Severity', 'Mức độ')}>{finding.result === 'FAIL' || zapLabel(finding.rule_id, t) ? <SeverityBadge severity={finding.severity} /> : '–'}</td>
          <td><a className="n52-link" href={link('results', report.id, finding.id)}>{t('Details', 'Chi tiết')} →</a></td>
        </tr>)}
      </Table>}
  </section>;
}

function FindingPanel({ finding, report, onChange }: { finding: Finding; report: Report; onChange: (report: Report) => void }) {
  const { lang, t } = useLanguage();
  const isProblem = finding.result === 'FAIL' || finding.result === 'ERROR';
  const canExplain = useCan('ANALYST') && isProblem;
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const words = plain(finding, t);
  const note = finding.result === 'ERROR' && zapLabel(finding.rule_id, t)
    ? t('Imported ZAP alert. Review the original evidence before treating it as a confirmed issue.', 'Cảnh báo nhập từ ZAP. Cần đối chiếu bằng chứng gốc trước khi kết luận có lỗi.')
    : noteText(finding.description, t);
  const ai = finding.explanation;

  async function explain(provider: string, confirmed: boolean) {
    setProblem(null);
    try {
      onChange(await explainFinding(report.id, finding.id, provider, lang, confirmed));
    } catch (error) {
      setProblem({ error });
    }
  }

  return <Modal title={headline(finding, t)} onClose={() => go('results', report.id)}
    above={<><ResultBadge result={finding.result} />{isProblem && <SeverityBadge severity={finding.severity} />}</>}>
    <p className="n52-note"><code>{finding.method} {finding.endpoint}</code> · {report.target_name} {report.version_label}</p>

    {isProblem ? <>
      <section><h3>{t('Why it matters', 'Vì sao cần quan tâm')}</h3><p>{finding.result === 'FAIL' ? words.why : note ?? t('The check could not reach a clear answer, so it is not counted as passed. Run it again.', 'Lần kiểm tra chưa có câu trả lời rõ ràng nên không được tính là đạt. Hãy chạy lại.')}</p></section>
      {finding.result === 'FAIL' && note && <section><h3>{t('What happened', 'Điều đã xảy ra')}</h3><p>{note}</p></section>}
      {finding.result === 'FAIL' && <section><h3>{t('How to fix it', 'Cách sửa')}</h3><p>{words.fix}</p></section>}
      <AgentPrompt finding={finding} report={report} />
      <section className="n52-card n52-stack">
        <h3><Sparkles size={18} aria-hidden /> {t('AI assistant', 'Trợ lý AI')}</h3>
        {ai ? <>
          <p>{ai.explanation}</p>
          <p><strong>{t('Impact', 'Ảnh hưởng')}:</strong> {ai.impact}</p>
          <ol>{ai.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
          <p className="n52-note">{t('Advice from a language model; it can be wrong. Verify before changing code.', 'Đây là gợi ý của AI, có thể sai. Hãy kiểm chứng trước khi sửa mã.')} {ai.model}{ai.external && ` · ${t('external', 'bên ngoài')}`}</p>
        </> : <p>{canExplain ? t('Get an explanation and fixes for this exact case.', 'Nhận lời giải thích và cách sửa cho đúng trường hợp này.') : t('No explanation has been written yet.', 'Chưa có lời giải thích nào.')}</p>}
        {canExplain && <ProviderPicker action={ai ? t('Explain again', 'Giải thích lại') : t('Explain this', 'Giải thích giúp tôi')} busyLabel={t('Writing… about a minute', 'Đang viết… khoảng một phút')}
          sent={t('I am allowed to send the method, path, category and outcome of this check to this service outside this machine.', 'Tôi được phép gửi phương thức, đường dẫn, loại lỗi và kết quả của mục này tới dịch vụ bên ngoài máy này.')}
          localNote={t('Runs on this machine; nothing leaves it.', 'Chạy trên máy này, không gửi gì ra ngoài.')} onRun={explain} />}
        {problem && <RequestError error={problem.error} />}
      </section>
    </> : <p>{note ? note : finding.result === 'PASS' ? t('The system answered as it should in this check.', 'Trong lần kiểm tra này, hệ thống đã phản hồi đúng như mong đợi.') : t('This was outside what was allowed for this run, so nothing is known about it.', 'Nội dung này nằm ngoài phạm vi được phép của lần chạy, nên chưa có kết luận.')}</p>}

    <details className="n52-details"><summary>{t('Technical details', 'Chi tiết kỹ thuật')}</summary>
      <dl className="n52-facts">
        <dt>{t('Category', 'Loại')}</dt><dd>{finding.category}</dd>
        {finding.rule_id && <><dt>{t('Rule', 'Mã luật')}</dt><dd><code>{finding.rule_id}</code></dd></>}
        {finding.expected_result && <><dt>{t('Expected', 'Mong đợi')}</dt><dd>{finding.expected_result}</dd></>}
        {finding.actual_result && <><dt>{t('Observed', 'Thực tế')}</dt><dd>{finding.actual_result}</dd></>}
        {finding.remediation && <><dt>{t('Guidance', 'Hướng dẫn')}</dt><dd>{finding.remediation}</dd></>}
        {report.source_run_id && <><dt>{t('Source run', 'Lần chạy nguồn')}</dt><dd>{report.source_run_id}</dd></>}
      </dl>
      {finding.evidence.map((item, index) => <div key={index} className="n52-code"><div>{t('Evidence', 'Bằng chứng')} · {item.actor}</div>
        <pre>{[item.request, item.response].filter(Boolean).join('\n\n')}</pre></div>)}
    </details>
  </Modal>;
}
