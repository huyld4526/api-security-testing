import { useCallback, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, ExternalLink } from 'lucide-react';
import { createKiwiCases, fetchKiwi, fetchKiwiCaseMapping, updateKiwi } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { useCan } from '../lib/session';
import { EmptyState, PageHeading, RequestError, ResourceView, SelectedReport, useResource, type ReportSelection } from '../components/ReportUI';

function safeRunLink(runUrl: string | null) {
  if (!runUrl) return null;
  try {
    const url = new URL(runUrl);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url.href;
  } catch { /* A malformed link is not usable. */ }
  return null;
}

export function Kiwi(props: ReportSelection) {
  const { t } = useLanguage();
  return <div className="flow-page">
    <PageHeading section={t('INTEGRATIONS', 'TÍCH HỢP')} title="Kiwi TCMS"
      description={t('Push a completed report into Kiwi TCMS, then read back case execution statuses.', 'Đưa báo cáo đã hoàn tất lên Kiwi TCMS, sau đó đọc lại trạng thái thực thi của các trường hợp kiểm thử.')} />
    <SelectedReport {...props}>{selected => <KiwiReport key={selected.id} id={selected.id} />}</SelectedReport>
  </div>;
}

function KiwiReport({ id }: { id: string }) {
  const { t } = useLanguage();
  const canSync = useCan('ANALYST');
  const load = useCallback((signal: AbortSignal) => fetchKiwi(id, signal), [id]);
  const { state, setState, reload } = useResource(load);
  const [busy, setBusy] = useState<'push' | 'pull' | null>(null);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);

  async function sync(action: 'push' | 'pull') {
    setProblem(null);
    setBusy(action);
    try {
      const data = await updateKiwi(id, action);
      setState({ status: 'ready', data });
    } catch (error) {
      setProblem({ error });
    } finally {
      setBusy(null);
    }
  }

  return <ResourceView state={state} reload={reload}>{snapshot => {
    const runUrl = safeRunLink(snapshot.run_url);
    return <>
      <section className="flow-card report-section report-stack">
        <div className="flow-section-title"><div>
          <h2>{t('Sync this report', 'Đồng bộ báo cáo này')}</h2>
          <p>{snapshot.configured
            ? t('Kiwi TCMS is configured on the server.', 'Kiwi TCMS đã được cấu hình trên máy chủ.')
            : t('Kiwi TCMS is not configured for this target version. Push and read-back are unavailable.', 'Kiwi TCMS chưa được cấu hình cho phiên bản mục tiêu này. Không thể gửi hoặc đọc lại kết quả.')}</p>
        </div></div>
        <dl className="report-values">
          <dt>{t('Kiwi run', 'Lần kiểm thử Kiwi')}</dt><dd>{snapshot.run_id ?? t('Not linked', 'Chưa liên kết')}{runUrl && <> · <a className="report-link" href={runUrl} target="_blank" rel="noreferrer">{t('Open in Kiwi', 'Mở trong Kiwi')} <ExternalLink size={13} /></a></>}</dd>
          <dt>{t('Last sync job', 'Tác vụ đồng bộ gần nhất')}</dt><dd>{snapshot.job_status ?? t('No job recorded', 'Chưa ghi nhận tác vụ')}</dd>
        </dl>
        <div className="report-actions">
          <button type="button" className="report-button report-button-primary" disabled={!canSync || !snapshot.configured || busy !== null} onClick={() => void sync('push')}>
            <ArrowUpFromLine size={16} />{t('Push report to Kiwi', 'Gửi báo cáo lên Kiwi')}
          </button>
          <button type="button" className="report-button" disabled={!canSync || !snapshot.configured || snapshot.run_id == null || busy !== null} onClick={() => void sync('pull')}>
            <ArrowDownToLine size={16} />{t('Read back from Kiwi', 'Đọc lại kết quả từ Kiwi')}
          </button>
          <button type="button" className="report-button" disabled={busy !== null} onClick={() => { setProblem(null); reload(); }}>
            {t('Reload saved snapshot', 'Tải lại bản ghi đã lưu')}
          </button>
          {busy && <span role="status">{busy === 'push' ? t('Pushing report…', 'Đang gửi báo cáo…') : t('Reading case statuses…', 'Đang đọc trạng thái kiểm thử…')}</span>}
        </div>
        {problem && <RequestError error={problem.error} />}
      </section>
      <section className="flow-card">
        <div className="flow-card-head"><div>
          <h2>{t('Saved Kiwi case snapshot', 'Trạng thái kiểm thử Kiwi đã lưu')}</h2>
          <p>{t('This is the last snapshot stored by the portal, not a live view of Kiwi.', 'Đây là bản ghi gần nhất đã được lưu trên cổng thông tin, không phải dữ liệu trực tiếp từ Kiwi.')}</p>
        </div></div>
        {!snapshot.cases.length ? <EmptyState>{t('No Kiwi cases are stored for this report.', 'Chưa lưu trường hợp kiểm thử Kiwi nào cho báo cáo này.')}</EmptyState> : <div className="flow-table-wrap"><table className="flow-table">
          <thead><tr><th scope="col">{t('Local case ID', 'ID kiểm thử cục bộ')}</th><th scope="col">{t('Kiwi case ID', 'ID kiểm thử Kiwi')}</th><th scope="col">{t('Execution status', 'Trạng thái thực thi')}</th></tr></thead>
          <tbody>{snapshot.cases.map(item => <tr key={item.id}><td><code>{item.id}</code></td><td>{item.case_id}</td><td>{item.status}</td></tr>)}</tbody>
        </table></div>}
      </section>
      <CaseMapping id={id} configured={snapshot.configured} />
    </>;
  }}</ResourceView>;
}

function CaseMapping({ id, configured }: { id: string; configured: boolean }) {
  const { t } = useLanguage();
  const isAdmin = useCan('ADMIN');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ created: number; added: number } | null>(null);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);

  async function create() {
    setBusy(true);
    setDone(null);
    setProblem(null);
    try {
      setDone(await createKiwiCases(id));
    } catch (error) {
      setProblem({ error });
    } finally {
      setBusy(false);
    }
  }

  const load = useCallback((signal: AbortSignal) => fetchKiwiCaseMapping(id, signal), [id]);
  const { state, reload } = useResource(load);
  return <section className="flow-card">
    <div className="flow-card-head"><div>
      <h2>{t('Test case mapping', 'Ánh xạ ca kiểm thử')}</h2>
      <p>{t('Before pushing, each check needs a Confirmed case in the Kiwi plan of this version. Cases are matched on the [N52:…] code at the start of the summary.', 'Trước khi gửi, mỗi mục kiểm tra cần một ca đã xác nhận trong Test Plan của phiên bản này. Ca được ghép theo mã [N52:…] ở đầu tiêu đề.')}</p>
    </div>
      {isAdmin && configured && <button type="button" className="report-button" disabled={busy} onClick={() => void create()}>
        {busy ? t('Creating cases…', 'Đang tạo ca…') : t('Create missing cases in Kiwi', 'Tạo ca còn thiếu trong Kiwi')}</button>}
    </div>
    {done && <p role="status" className="report-message report-section">{done.added
      ? t(`Added ${done.added} case(s) to the plan, ${done.created} of them new.`, `Đã thêm ${done.added} ca vào Test Plan, trong đó ${done.created} ca mới tạo.`)
      : t('The plan already has every case.', 'Test Plan đã có đủ ca.')}</p>}
    {problem && <div className="report-section"><RequestError error={problem.error} /></div>}
    <ResourceView state={state} reload={reload}>{rows => !rows.length
      ? <EmptyState>{t('No checks to map.', 'Không có ca cần ánh xạ.')}</EmptyState>
      : <div className="flow-table-wrap"><table className="flow-table">
        <thead><tr><th scope="col">{t('Endpoint', 'Điểm cuối')}</th><th scope="col">{t('Kiwi case summary', 'Tiêu đề ca trong Kiwi')}</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}><td><code>{row.method} {row.endpoint}</code></td><td><code>{row.summary}</code></td></tr>)}</tbody>
      </table></div>}</ResourceView>
  </section>;
}
