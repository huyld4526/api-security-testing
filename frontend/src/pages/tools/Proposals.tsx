import { useCallback, useEffect, useState } from 'react';
import { cancelProposals, decideProposal, fetchProposals, requestProposals, type Proposal } from '../../lib/api';
import { useLanguage } from '../../lib/i18n';
import { plain } from '../../lib/plain';
import { useResource } from '../../lib/resource';
import { useCan } from '../../lib/session';
import { Badge, EmptyState, RequestError, ResourceView, SectionTitle, SeverityBadge, Table } from '../../ui/kit';
import { ProviderPicker } from '../../ui/ProviderPicker';

const statusTone: Record<Proposal['status'], string> = { PROPOSED: 'n52-medium', ACCEPTED: 'n52-pass', REJECTED: 'n52-skipped' };

export function Proposals({ versionId, onDecided }: { versionId: string; onDecided?: () => void }) {
  const { lang, t } = useLanguage();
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

  return <>
    <SectionTitle>{t('Suggestions from AI', 'Gợi ý của AI')}</SectionTitle>
    <p className="n52-note">{t('AI reads the API description and points out what to check. Ideas and severities can be wrong, so you decide: only what you accept is run.', 'AI đọc tài liệu API và nêu những chỗ nên kiểm tra. Ý tưởng và mức độ có thể sai, nên bạn là người quyết định: chỉ mục được nhận mới được chạy.')}</p>
    <ResourceView state={state} reload={reload}>{({ batch, proposals }) => <>
      <div className="n52-card n52-stack">
        {batch?.status === 'RUNNING' ? <div className="n52-actions" role="status">
          <span>{t('Generating with', 'Đang tạo bằng')} <code>{batch.model}</code>: {batch.operations_done}/{batch.operations_total} {t('operations. A laptop needs 5 to 10 minutes for 12.', 'endpoint. Máy tính cá nhân cần khoảng 5–10 phút cho 12 endpoint.')}</span>
          {canEdit && <button type="button" className="n52-btn" onClick={() => void act(() => cancelProposals(batch.id))}>{t('Cancel', 'Hủy')}</button>}
        </div> : canEdit && <ProviderPicker action={t('Ask AI for suggestions', 'Nhờ AI gợi ý')}
          sent={t('I am allowed to send the methods, paths and field names of up to 12 operations to this service outside this machine.', 'Tôi được phép gửi phương thức, đường dẫn và tên trường của tối đa 12 endpoint tới dịch vụ bên ngoài máy này.')}
          localNote={t('Runs on this machine; API details do not leave it. Each batch covers up to 12 operations.', 'Chạy trên máy này, thông tin API không ra ngoài. Mỗi lần xử lý tối đa 12 endpoint.')}
          onRun={(provider, confirmed) => act(() => requestProposals(versionId, provider, lang, confirmed))} />}
        {batch?.status === 'FAILED' && <p role="alert" className="n52-notice">{t('The last batch stopped', 'Lần tạo gần nhất bị dừng')}: {batch.error_message}</p>}
        {problem && <RequestError error={problem.error} />}
      </div>
      {!proposals.length ? <EmptyState>{t('No suggestions yet.', 'Chưa có gợi ý nào.')}</EmptyState>
        : <Table head={[t('Suggestion', 'Gợi ý'), t('About', 'Chủ đề'), t('Your decision', 'Quyết định')]}>
          {proposals.map(item => <ProposalRow key={item.id} item={item} canEdit={canEdit} onDecide={status => act(async () => { await decideProposal(item.id, status); onDecided?.(); })} />)}
        </Table>}
    </>}</ResourceView>
  </>;
}

function ProposalRow({ item, canEdit, onDecide }: { item: Proposal; canEdit: boolean; onDecide: (status: 'ACCEPTED' | 'REJECTED') => Promise<void> }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  async function decide(status: 'ACCEPTED' | 'REJECTED') { setBusy(true); await onDecide(status); setBusy(false); }
  const label = { PROPOSED: t('Waiting for you', 'Chờ bạn chọn'), ACCEPTED: t('Accepted', 'Đã nhận'), REJECTED: t('Rejected', 'Đã loại') }[item.status];
  return <tr>
    <td><strong>{item.title}</strong><small><code>{item.method} {item.path}</code></small>
      <p>{item.reason}</p><p>{t('Secure behaviour', 'Hành vi an toàn')}: {item.expected}</p></td>
    <td data-label={t('About', 'Chủ đề')}><strong>{plain(item, t).topic}</strong><div><SeverityBadge severity={item.severity} /></div><small>{item.model}{item.external && ` · ${t('external', 'bên ngoài')}`}</small></td>
    <td data-label={t('Your decision', 'Quyết định')}><Badge tone={statusTone[item.status]}>{label}</Badge>{item.decided_by_name && <small>{item.decided_by_name}</small>}
      {canEdit && <div className="n52-actions">
        {item.status !== 'ACCEPTED' && <button type="button" className="n52-btn" disabled={busy} onClick={() => void decide('ACCEPTED')}>{t('Accept', 'Nhận')}</button>}
        {item.status !== 'REJECTED' && <button type="button" className="n52-btn" disabled={busy} onClick={() => void decide('REJECTED')}>{t('Reject', 'Loại')}</button>}
      </div>}</td>
  </tr>;
}
