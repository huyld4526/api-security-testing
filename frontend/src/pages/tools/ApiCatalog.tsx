import { useCallback, useState } from 'react';
import { checksFor, needsOwnershipCheck } from '../../../../shared/openapi.ts';
import { fetchSpec, fetchTargets, fetchTraffic, importSpec, importTraffic, type Spec } from '../../lib/api';
import { useLanguage } from '../../lib/i18n';
import { formatDate, useResource } from '../../lib/resource';
import { useCan } from '../../lib/session';
import { Badge, EmptyState, Field, RequestError, ResourceView, SectionTitle, Table } from '../../ui/kit';
import { Proposals } from './Proposals';

// The API accepts 512 KiB per request and 8 MiB for descriptions, including the wrapper around the file.
const maxTrafficSize = 500 * 1024;
const maxSpecSize = 7 * 1024 * 1024;
type Version = { id: string; target_id: string; version_label: string };

export function ApiCatalog() {
  const { t } = useLanguage();
  const targets = useResource(fetchTargets);
  const [versionId, setVersionId] = useState('');
  return <ResourceView state={targets.state} reload={targets.reload}>{data => {
    const versions = data.flatMap(target => target.versions.map(item => ({ ...item, target_id: target.id })));
    const chosen = versions.find(item => item.id === versionId);
    return <>
      <Field label={t('Target version', 'Phiên bản mục tiêu')}>
        <select value={versionId} onChange={event => setVersionId(event.target.value)}><option value="">{t('Choose a target version', 'Chọn phiên bản mục tiêu')}</option>
          {data.filter(target => target.versions.length).map(target => <optgroup key={target.id} label={target.name}>
            {target.versions.map(item => <option key={item.id} value={item.id}>{item.version_label} · {item.environment}</option>)}</optgroup>)}
        </select></Field>
      {chosen && <VersionCatalog key={chosen.id} version={chosen} />}
    </>;
  }}</ResourceView>;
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
      : <section className="n52-card"><EmptyState>{t('No OpenAPI file has been imported for this version.', 'Phiên bản này chưa có tệp OpenAPI nào được nhập.')}</EmptyState></section>}</ResourceView>
    <Traffic key={state.status === 'ready' ? state.data.source?.id ?? '' : ''} versionId={version.id} />
  </>;
}

// Reads a JSON file the person picked; the callback gets the parsed document.
function JsonFile({ label, accept, maxSize = maxTrafficSize, onDocument }: { label: string; accept: string; maxSize?: number; onDocument: (fileName: string, document: unknown) => Promise<void> }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState('');
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);

  async function submit(file: File) {
    setProblem(null);
    setInvalid('');
    if (file.size > maxSize) { setInvalid(t(`The file is too large (limit: ${Math.round(maxSize / 1024)} KiB).`, `Tệp quá lớn (giới hạn ${Math.round(maxSize / 1024)} KiB).`)); return; }
    setBusy(true);
    try {
      let document: unknown;
      try {
        const text = await file.text();
        document = /\.ya?ml$/i.test(file.name) ? (await import('yaml')).parse(text) : JSON.parse(text);
      } catch {
        setInvalid(t('The file cannot be read. Check that it is complete.', 'Không đọc được tệp. Hãy kiểm tra tệp có đầy đủ và đúng định dạng không.'));
        return;
      }
      await onDocument(file.name, document);
    } catch (error) {
      setProblem({ error });
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Field label={label}>
      <input type="file" accept={accept} disabled={busy} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void submit(file);
      }} /></Field>
    {invalid && <div role="alert" className="n52-notice">{invalid}</div>}
    {problem && <RequestError error={problem.error} />}
  </>;
}

export function SpecImport({ versionId, onImported }: { versionId: string; onImported: (spec: Spec) => void }) {
  const { t } = useLanguage();
  return <section className="n52-card n52-stack">
    <JsonFile label={t('Choose an OpenAPI 3 file (JSON, YAML) or a Postman collection', 'Chọn tệp OpenAPI 3 (JSON, YAML) hoặc Postman Collection')} accept=".json,.yaml,.yml,application/json" maxSize={maxSpecSize}
      onDocument={async (fileName, document) => onImported(await importSpec(versionId, fileName, document))} />
    <p className="n52-note">{t('Only methods, paths, field names and types are stored. Descriptions, examples, saved tokens and the file itself are not.', 'Chỉ lưu phương thức, đường dẫn, tên và kiểu trường. Không lưu mô tả, ví dụ, token đã lưu hay tệp gốc.')}</p>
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
    <dl className="n52-stats">
      <div className="hCzTPW_card"><dt>{t('Operations', 'Endpoint')}</dt><dd>{rows.length}</dd></div>
      <div className="hCzTPW_card n52-pass"><dt>{t('With at least one check', 'Có ít nhất một kiểm tra')}</dt><dd>{rows.length - untested}</dd></div>
      <div className="hCzTPW_card n52-fail"><dt>{t('No checks', 'Chưa có kiểm tra')}</dt><dd>{untested}</dd></div>
      <div className="hCzTPW_card n52-error"><dt>{t('Ownership not checked', 'Chưa kiểm tra quyền sở hữu')}</dt><dd>{rows.filter(row => row.ownership).length}</dd></div>
    </dl>
    <SectionTitle action={<label className="n52-actions"><input type="checkbox" checked={onlyGaps} onChange={event => setOnlyGaps(event.target.checked)} />{t('Only gaps', 'Chỉ hiện chỗ còn thiếu')}</label>}>{spec.source!.file_name}</SectionTitle>
    <p className="n52-note">{t('Imported', 'Đã nhập')} {formatDate(spec.source!.created_at, lang)}. {t('Coverage means a suite has a check for the operation, not that it passed. "Ownership" is suggested for signed-in operations that name one object.', 'Có kiểm tra nghĩa là bộ kiểm thử có mục cho endpoint đó, không có nghĩa là đã đạt. "Quyền sở hữu" được gợi ý cho endpoint cần đăng nhập và trỏ tới một đối tượng cụ thể.')}</p>
    {!visible.length ? <EmptyState>{t('No gaps found.', 'Không còn chỗ thiếu.')}</EmptyState>
      : <Table head={['Endpoint', t('Sign-in', 'Đăng nhập'), t('Input', 'Dữ liệu vào'), t('Checks', 'Kiểm tra hiện có')]}>
        {visible.map(({ operation, checks, ownership }) => <tr key={`${operation.method} ${operation.path}`}>
          <td><code>{operation.method} {operation.path}</code>{operation.operation_id && <small>{operation.operation_id}</small>}</td>
          <td data-label={t('Sign-in', 'Đăng nhập')}>{operation.auth ? t('Declared', 'Có khai báo') : t('Not declared', 'Không khai báo')}</td>
          <td data-label={t('Input', 'Dữ liệu vào')}>{[...operation.parameters, ...operation.body].map(item => item.name).join(', ') || '–'}</td>
          <td data-label={t('Checks', 'Kiểm tra hiện có')}>{[...new Set(checks.map(check => check.category))].map(category => <Badge key={category}>{category}</Badge>)}
            {!checks.length && <Badge tone="n52-skipped">{t('None', 'Chưa có')}</Badge>}
            {ownership && <small>{t('Suggested: check that other users are denied', 'Gợi ý: kiểm tra người khác bị từ chối')}</small>}</td>
        </tr>)}
      </Table>}
  </>;
}

function Traffic({ versionId }: { versionId: string }) {
  const { lang, t } = useLanguage();
  const load = useCallback((signal: AbortSignal) => fetchTraffic(versionId, signal), [versionId]);
  const { state, setState, reload } = useResource(load);
  const canImport = useCan('ANALYST');
  return <>
    <SectionTitle>{t('Mobile app traffic', 'Lưu lượng từ app di động')}</SectionTitle>
    <section className="n52-card n52-stack">
      <p>{t('Compare what the app really calls with the specification. Endpoints missing from the specification are the ones nobody reviews (OWASP API9).', 'So những gì app thực sự gọi với tài liệu API. Endpoint không có trong tài liệu là chỗ không ai rà soát (OWASP API9).')}</p>
      {canImport && <JsonFile label={t('Import a HAR file or the lab proxy export (JSON)', 'Nhập tệp HAR hoặc tệp xuất của proxy lab (JSON)')} accept=".har,.json,application/json"
        onDocument={async (fileName, document) => setState({ status: 'ready', data: await importTraffic(versionId, fileName, document) })} />}
      <p className="n52-note">{t('Only methods, paths and status codes are stored.', 'Chỉ lưu phương thức, đường dẫn và mã trạng thái.')}</p>
    </section>
    <ResourceView state={state} reload={reload}>{data => !data.source
      ? <EmptyState>{t('No traffic has been imported for this version.', 'Phiên bản này chưa có lưu lượng nào được nhập.')}</EmptyState>
      : <>
        <p className="n52-note">{data.source.file_name} · {formatDate(data.source.created_at, lang)}
          {!data.documented && ` · ${t('Import an OpenAPI file to compare.', 'Hãy nhập tệp OpenAPI để đối chiếu.')}`}</p>
        <Table head={[t('Called by the app', 'App đã gọi'), t('Calls', 'Số lần'), t('Status codes', 'Mã trạng thái'), t('In the specification', 'Trong tài liệu')]}>
          {data.operations.map(item => <tr key={`${item.method} ${item.path}`}>
            <td><code>{item.method} {item.path}</code></td><td data-label={t('Calls', 'Số lần')}>{item.calls}</td><td data-label={t('Status codes', 'Mã trạng thái')}>{item.statuses.join(', ')}</td>
            <td data-label={t('In the specification', 'Trong tài liệu')}><Badge tone={item.documented ? 'n52-pass' : 'n52-fail'}>{item.documented ? t('Yes', 'Có') : t('Not documented', 'Không có')}</Badge></td>
          </tr>)}
        </Table>
        {data.unused.length > 0 && <p className="n52-note">{t('In the specification but never called in this recording', 'Có trong tài liệu nhưng bản ghi này không gọi')}: {data.unused.map(item => `${item.method} ${item.path}`).join(' · ')}</p>}
      </>}</ResourceView>
  </>;
}
