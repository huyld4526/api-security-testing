import { useCallback, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { cancelProposals, decideProposal, fetchProposals, fetchProviders, requestProposals, type Proposal } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { useCan } from '../lib/session';
import { EmptyState, RequestError, ResourceView, SeverityBadge, useResource } from '../components/ReportUI';

const statusClass: Record<Proposal['status'], string> = { PROPOSED: 'severity-medium', ACCEPTED: 'result-pass', REJECTED: 'result-skipped' };

export function Proposals({ versionId }: { versionId: string }) {
  const { t } = useLanguage();
  const canEdit = useCan('ANALYST');
  const load = useCallback((signal: AbortSignal) => fetchProposals(versionId, signal), [versionId]);
  const { state, setState, reload } = useResource(load);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const running = state.status === 'ready' && state.data.batch?.status === 'RUNNING';

  useEffect(() => {
    if (!running) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      load(controller.signal).then(data => { if (!controller.signal.aborted) setState({ status: 'ready', data }); }, () => { /* The next tick tries again. */ });
    }, 3000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [running, load, setState]);

  async function act(action: () => Promise<unknown>) {
    setProblem(null);
    try {
      await action();
      setState({ status: 'ready', data: await load(new AbortController().signal) });
    } catch (error) {
      setProblem({ error });
    }
  }

  return <section className="flow-card">
    <div className="flow-card-head"><div><h2>{t('Suggested test cases', 'Ca kiểm thử được đề xuất')}</h2>
      <p>{t('Written by a language model from the operations without checks. Check the severity too. They can be wrong. Nothing runs until you accept it; accepted ideas that fit a safe template can be run from Test runs.', 'Do mô hình ngôn ngữ viết từ các endpoint còn thiếu kiểm tra. Đề xuất và mức độ có thể sai. Chưa được nhận thì không chạy; mục đã nhận và có mẫu an toàn sẽ chạy được ở màn Chạy kiểm thử.')}</p></div></div>
    <ResourceView state={state} reload={reload}>{({ batch, proposals }) => <>
      <div className="report-section report-stack">
        {batch?.status === 'RUNNING' ? <div className="report-actions" role="status">
          <span>{t('Generating with', 'Đang tạo bằng')} <code>{batch.model}</code>: {batch.operations_done}/{batch.operations_total} {t('operations. A laptop needs 5 to 10 minutes for 12.', 'endpoint. Máy tính cá nhân cần khoảng 5–10 phút cho 12 endpoint.')}</span>
          {canEdit && <button className="report-button" onClick={() => void act(() => cancelProposals(batch.id))}>{t('Cancel', 'Hủy')}</button>}
        </div> : canEdit && <Generate onRequest={(provider, language, confirmed) => act(() => requestProposals(versionId, provider, language, confirmed))} />}
        {batch?.status === 'FAILED' && <p role="alert" className="report-message">{t('The last batch stopped', 'Lần tạo gần nhất bị dừng')}: {batch.error_message}</p>}
        {problem && <RequestError error={problem.error} />}
      </div>
      {!proposals.length ? <EmptyState>{t('No suggestions yet.', 'Chưa có đề xuất nào.')}</EmptyState> : <div className="flow-table-wrap"><table className="flow-table">
        <thead><tr><th scope="col">{t('Suggestion', 'Đề xuất')}</th><th scope="col">{t('Category', 'Danh mục')}</th><th scope="col">{t('Review', 'Duyệt')}</th></tr></thead>
        <tbody>{proposals.map(item => <ProposalRow key={item.id} item={item} canEdit={canEdit} onDecide={status => act(() => decideProposal(item.id, status))} />)}</tbody>
      </table></div>}
    </>}</ResourceView>
  </section>;
}

function ProposalRow({ item, canEdit, onDecide }: { item: Proposal; canEdit: boolean; onDecide: (status: 'ACCEPTED' | 'REJECTED') => Promise<void> }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  async function decide(status: 'ACCEPTED' | 'REJECTED') { setBusy(true); await onDecide(status); setBusy(false); }
  const label = { PROPOSED: t('Waiting for review', 'Chờ duyệt'), ACCEPTED: t('Accepted', 'Chấp nhận'), REJECTED: t('Rejected', 'Từ chối') }[item.status];
  return <tr>
    <td className="proposal-text"><strong>{item.title}</strong><small><code>{item.method} {item.path}</code></small>
      <p>{item.reason}</p><p>{t('Secure behaviour', 'Hành vi an toàn')}: {item.expected}</p></td>
    <td>{item.category}<div><SeverityBadge severity={item.severity} /></div><small>{item.model}{item.external && ` · ${t('external', 'bên ngoài')}`}</small></td>
    <td><span className={`flow-result ${statusClass[item.status]}`}>{label}</span>{item.decided_by_name && <small>{item.decided_by_name}</small>}
      {canEdit && <div className="report-actions">
        {item.status !== 'ACCEPTED' && <button className="report-button" disabled={busy} onClick={() => void decide('ACCEPTED')}>{t('Accept', 'Nhận')}</button>}
        {item.status !== 'REJECTED' && <button className="report-button" disabled={busy} onClick={() => void decide('REJECTED')}>{t('Reject', 'Loại')}</button>}
      </div>}</td>
  </tr>;
}

function Generate({ onRequest }: { onRequest: (provider: string, language: 'vi' | 'en', confirmed: boolean) => Promise<void> }) {
  const { lang, t } = useLanguage();
  const providers = useResource(fetchProviders);
  const isAdmin = useCan('ADMIN');
  const [chosen, setChosen] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  return <ResourceView state={providers.state} reload={providers.reload}>{data => {
    const provider = data.find(item => item.id === chosen) ?? data[0];
    const blocked = provider.external && !isAdmin;
    return <>
      <div className="report-actions">
        <select aria-label={t('Language model', 'Mô hình ngôn ngữ')} value={provider.id} onChange={event => { setChosen(event.target.value); setConfirmed(false); }}>
          {data.map(item => <option key={item.id} value={item.id}>{item.external ? t('External service', 'Dịch vụ bên ngoài') : t('This machine (Ollama)', 'Trên máy này (Ollama)')} · {item.model}</option>)}
        </select>
        <button className="report-button report-button-primary" disabled={busy || Boolean(provider.problem) || blocked || (provider.external && !confirmed)}
          onClick={() => { setBusy(true); void onRequest(provider.id, lang, confirmed).finally(() => { setBusy(false); setConfirmed(false); }); }}>
          <Sparkles size={15} />{t('Suggest test cases', 'Đề xuất ca kiểm thử')}</button>
        {provider.problem && <button className="report-button" onClick={providers.reload}>{t('Check again', 'Kiểm tra lại')}</button>}
      </div>
      {provider.problem && <p className="report-message" role="status">{provider.problem}</p>}
      {provider.external ? blocked
        ? <p className="report-note">{t('Only an administrator can use an external provider.', 'Chỉ quản trị viên được dùng dịch vụ bên ngoài.')}</p>
        : <label className="report-message"><span><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> {t('I am allowed to send the methods, paths and field names of up to 12 operations to this service outside this machine.', 'Tôi được phép gửi phương thức, đường dẫn và tên trường của tối đa 12 endpoint tới dịch vụ bên ngoài máy này.')}</span></label>
        : <p className="report-note">{t('Runs on this machine; API details do not leave it. Each batch covers up to 12 operations.', 'Chạy trên máy này, thông tin API không ra ngoài. Mỗi lần xử lý tối đa 12 endpoint.')}</p>}
    </>;
  }}</ResourceView>;
}
