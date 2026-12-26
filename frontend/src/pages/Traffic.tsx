import { useCallback, useState } from 'react';
import { fetchTraffic, importTraffic } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { useCan } from '../lib/session';
import { EmptyState, formatDate, RequestError, ResourceView, useResource } from '../components/ReportUI';

export function Traffic({ versionId }: { versionId: string }) {
  const { lang, t } = useLanguage();
  const load = useCallback((signal: AbortSignal) => fetchTraffic(versionId, signal), [versionId]);
  const { state, setState, reload } = useResource(load);
  const canImport = useCan('ANALYST');
  const [invalid, setInvalid] = useState('');
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(file: File) {
    setInvalid('');
    setProblem(null);
    if (file.size > 500 * 1024) { setInvalid(t('The file is too large (limit: 500 KiB).', 'Tệp quá lớn (giới hạn 500 KiB).')); return; }
    setBusy(true);
    try {
      let document: unknown;
      try { document = JSON.parse(await file.text()); } catch { setInvalid(t('The file is not valid JSON.', 'Tệp không phải JSON hợp lệ.')); return; }
      setState({ status: 'ready', data: await importTraffic(versionId, file.name, document) });
    } catch (error) {
      setProblem({ error });
    } finally {
      setBusy(false);
    }
  }

  return <section className="flow-card">
    <div className="flow-card-head"><div><h2>{t('Mobile app traffic', 'Lưu lượng từ app di động')}</h2>
      <p>{t('Compare what the app really calls with the specification. Endpoints missing from the specification are the ones nobody reviews (OWASP API9).', 'So những gì app thực sự gọi với tài liệu API. Endpoint không có trong tài liệu là chỗ không ai rà soát (OWASP API9).')}</p></div></div>
    <div className="report-section report-stack">
      {canImport && <label className="report-field"><span className="flow-label">{t('Import a HAR file or the lab proxy export (JSON)', 'Nhập tệp HAR hoặc tệp xuất của proxy lab (JSON)')}</span>
        <input type="file" accept=".har,.json,application/json" disabled={busy} onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void submit(file);
        }} /></label>}
      <p className="report-note">{t('Only methods, paths and status codes are stored.', 'Chỉ lưu phương thức, đường dẫn và mã trạng thái.')}</p>
      {invalid && <div role="alert" className="report-message">{invalid}</div>}
      {problem && <RequestError error={problem.error} />}
    </div>
    <ResourceView state={state} reload={reload}>{data => !data.source
      ? <EmptyState>{t('No traffic has been imported for this version.', 'Phiên bản này chưa có lưu lượng nào được nhập.')}</EmptyState>
      : <>
        <p className="report-note report-section">{data.source.file_name} · {formatDate(data.source.created_at, lang)}
          {!data.documented && ` · ${t('Import an OpenAPI file to compare.', 'Hãy nhập tệp OpenAPI để đối chiếu.')}`}</p>
        <div className="flow-table-wrap"><table className="flow-table">
          <thead><tr><th scope="col">{t('Called by the app', 'App đã gọi')}</th><th scope="col">{t('Calls', 'Số lần')}</th><th scope="col">{t('Status codes', 'Mã trạng thái')}</th><th scope="col">{t('In the specification', 'Trong tài liệu')}</th></tr></thead>
          <tbody>{data.operations.map(item => <tr key={`${item.method} ${item.path}`}>
            <td><code>{item.method} {item.path}</code></td><td>{item.calls}</td><td>{item.statuses.join(', ')}</td>
            <td><span className={`flow-result ${item.documented ? 'result-pass' : 'result-fail'}`}>{item.documented ? t('Yes', 'Có') : t('Not documented', 'Không có')}</span></td>
          </tr>)}</tbody>
        </table></div>
        {data.unused.length > 0 && <p className="report-note report-section">{t('In the specification but never called in this recording', 'Có trong tài liệu nhưng bản ghi này không gọi')}: {data.unused.map(item => `${item.method} ${item.path}`).join(' · ')}</p>}
      </>}</ResourceView>
  </section>;
}
