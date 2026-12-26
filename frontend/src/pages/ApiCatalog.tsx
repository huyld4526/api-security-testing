import { useCallback, useState } from 'react';
import { checksFor, needsOwnershipCheck } from '../../../shared/openapi.ts';
import { fetchSpec, fetchTargets, importSpec, type Spec } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { useCan } from '../lib/session';
import { Proposals } from './Proposals';
import { Traffic } from './Traffic';
import { EmptyState, formatDate, PageHeading, RequestError, ResourceView, useResource } from '../components/ReportUI';

// The API accepts 512 KiB per request, including the wrapper around the file.
const maxFileSize = 500 * 1024;
type Version = { id: string; target_id: string; version_label: string };

export function ApiCatalog() {
  const { t } = useLanguage();
  const targets = useResource(fetchTargets);
  const [versionId, setVersionId] = useState('');
  return <div className="flow-page">
    <PageHeading section={t('API CATALOG', 'DANH MỤC API')} title={t('API catalog', 'Danh mục API')}
      description={t('Import an OpenAPI 3 file to see every operation and which ones no test covers yet. Targets are not contacted.', 'Nhập tệp OpenAPI 3 để xem mọi endpoint và những chỗ chưa có kiểm thử. Portal không kết nối đến mục tiêu.')} />
    <ResourceView state={targets.state} reload={targets.reload}>{data => {
      const versions = data.flatMap(target => target.versions.map(item => ({ ...item, target_id: target.id })));
      const chosen = versions.find(item => item.id === versionId);
      return <>
        <section className="flow-card report-section"><label className="report-field"><span className="flow-label">{t('Target version', 'Phiên bản mục tiêu')}</span>
          <select value={versionId} onChange={event => setVersionId(event.target.value)}><option value="">{t('Choose a target version', 'Chọn phiên bản mục tiêu')}</option>
            {data.filter(target => target.versions.length).map(target => <optgroup key={target.id} label={target.name}>
              {target.versions.map(item => <option key={item.id} value={item.id}>{item.version_label} · {item.environment}</option>)}</optgroup>)}
          </select></label></section>
        {chosen && <VersionCatalog key={chosen.id} version={chosen} />}
      </>;
    }}</ResourceView>
  </div>;
}

function VersionCatalog({ version }: { version: Version }) {
  const { t } = useLanguage();
  const load = useCallback((signal: AbortSignal) => fetchSpec(version.id, signal), [version.id]);
  const { state, setState, reload } = useResource(load);
  const canImport = useCan('ANALYST');
  return <>
    {canImport && <SpecImport versionId={version.id} onImported={data => setState({ status: 'ready', data })} />}
    <ResourceView state={state} reload={reload}>{spec => spec.source
      ? <><Operations spec={spec} version={version} /><Proposals key={spec.source.id} versionId={version.id} /></>
      : <section className="flow-card"><EmptyState>{t('No OpenAPI file has been imported for this version.', 'Phiên bản này chưa có tệp OpenAPI nào được nhập.')}</EmptyState></section>}</ResourceView>
    <Traffic key={state.status === 'ready' ? state.data.source?.id ?? '' : ''} versionId={version.id} />
  </>;
}

function SpecImport({ versionId, onImported }: { versionId: string; onImported: (spec: Spec) => void }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState('');
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);

  async function submit(file: File) {
    setProblem(null);
    setInvalid('');
    if (file.size > maxFileSize) { setInvalid(t('The file is too large (limit: 500 KiB).', 'Tệp quá lớn (giới hạn 500 KiB).')); return; }
    setBusy(true);
    try {
      let document: unknown;
      try { document = JSON.parse(await file.text()); } catch {
        setInvalid(t('The file is not valid JSON. Export the OpenAPI document as JSON, not YAML.', 'Tệp không phải JSON hợp lệ. Hãy xuất tài liệu OpenAPI dạng JSON, không phải YAML.'));
        return;
      }
      onImported(await importSpec(versionId, file.name, document));
    } catch (error) {
      setProblem({ error });
    } finally {
      setBusy(false);
    }
  }

  return <section className="flow-card report-section report-stack">
    <label className="report-field"><span className="flow-label">{t('Import an OpenAPI 3 file (JSON)', 'Nhập tệp OpenAPI 3 (JSON)')}</span>
      <input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void submit(file);
      }} /></label>
    <p className="report-note">{t('Only methods, paths, field names and types are stored. Descriptions, examples and the file itself are not.', 'Chỉ lưu phương thức, đường dẫn, tên và kiểu trường. Không lưu mô tả, ví dụ hay tệp gốc.')}</p>
    {invalid && <div role="alert" className="report-message">{invalid}</div>}
    {problem && <RequestError error={problem.error} />}
  </section>;
}

function Operations({ spec, version }: { spec: Spec; version: Version }) {
  const { lang, t } = useLanguage();
  const [onlyGaps, setOnlyGaps] = useState(false);
  const rows = spec.operations.map(operation => {
    const checks = checksFor(version, operation);
    return { operation, checks, ownership: needsOwnershipCheck(operation, checks) };
  });
  const untested = rows.filter(row => !row.checks.length).length;
  const visible = onlyGaps ? rows.filter(row => !row.checks.length || row.ownership) : rows;
  return <>
    <div className="report-grid">
      <div className="flow-summary"><div className="flow-summary-label">{t('Operations', 'Endpoint')}</div><strong>{rows.length}</strong></div>
      <div className="flow-summary"><div className="flow-summary-label">{t('With at least one check', 'Có ít nhất một kiểm tra')}</div><strong>{rows.length - untested}</strong></div>
      <div className="flow-summary"><div className="flow-summary-label">{t('No checks', 'Chưa có kiểm tra')}</div><strong>{untested}</strong></div>
      <div className="flow-summary"><div className="flow-summary-label">{t('Ownership not checked', 'Chưa kiểm tra quyền sở hữu')}</div><strong>{rows.filter(row => row.ownership).length}</strong></div>
    </div>
    <section className="flow-card">
      <div className="flow-card-head"><div><h2>{spec.source!.file_name}</h2><p>{t('Imported', 'Đã nhập')} {formatDate(spec.source!.created_at, lang)}</p></div>
        <label className="report-actions"><input type="checkbox" checked={onlyGaps} onChange={event => setOnlyGaps(event.target.checked)} />{t('Only gaps', 'Chỉ hiện chỗ còn thiếu')}</label></div>
      <p className="report-note report-section">{t('Coverage means a suite has a check for the operation, not that it passed. "Ownership" is suggested for signed-in operations that name one object.', 'Có kiểm tra nghĩa là bộ kiểm thử có mục cho endpoint đó, không có nghĩa là đã đạt. "Quyền sở hữu" được gợi ý cho endpoint cần đăng nhập và trỏ tới một đối tượng cụ thể.')}</p>
      {!visible.length ? <EmptyState>{t('No gaps found.', 'Không còn chỗ thiếu.')}</EmptyState> : <div className="flow-table-wrap"><table className="flow-table">
        <thead><tr><th scope="col">Endpoint</th><th scope="col">{t('Sign-in', 'Đăng nhập')}</th><th scope="col">{t('Input', 'Dữ liệu vào')}</th><th scope="col">{t('Checks', 'Kiểm tra hiện có')}</th></tr></thead>
        <tbody>{visible.map(({ operation, checks, ownership }) => <tr key={`${operation.method} ${operation.path}`}>
          <td><code>{operation.method} {operation.path}</code>{operation.operation_id && <small>{operation.operation_id}</small>}</td>
          <td>{operation.auth ? t('Declared', 'Có khai báo') : t('Not declared', 'Không khai báo')}</td>
          <td>{[...operation.parameters, ...operation.body].map(item => item.name).join(', ') || '–'}</td>
          <td>{[...new Set(checks.map(check => check.category))].map(category => <span key={category} className="flow-tag">{category}</span>)}
            {!checks.length && <span className="flow-result result-skipped">{t('None', 'Chưa có')}</span>}
            {ownership && <small>{t('Suggested: check that other users are denied', 'Gợi ý: kiểm tra người khác bị từ chối')}</small>}</td>
        </tr>)}</tbody>
      </table></div>}
    </section>
  </>;
}
