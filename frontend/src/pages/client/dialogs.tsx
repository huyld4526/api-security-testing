import { useRef, useState } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { alreadyThere, backupSchema, isBackup, type Backup } from '../../../../shared/client/backup.ts';
import { codeFor, ConvertError, fromOperations, isPostmanCollection, isPostmanEnvironment, languages, readCurl, readPostmanCollection, readPostmanEnvironment, writePostmanCollection, writePostmanEnvironment } from '../../../../shared/client/convert.ts';
import type { ApiRequest, Collection, Environment, Item, RequestAuth, Shared, Variable } from '../../../../shared/client/model.ts';
import { readRows, requestsIn, runAll, toJUnit, type Result, type Session, type Tools } from '../../../../shared/client/run.ts';
import { readOpenApi, SpecError } from '../../../../shared/readOpenApi.ts';
import { fetchTargets, importSpec, type Target } from '../../lib/api';
import { addCollection, changeCollection, changeItem, fetchCollection, fetchCollections, fetchEnvironments, removeEnvironment, saveEnvironment } from '../../lib/client';
import { useLanguage } from '../../lib/i18n';
import { serverText } from '../../lib/messages';
import { useResource } from '../../lib/resource';
import { go, link } from '../../lib/route';
import { Badge, EmptyState, Field, Modal, RequestError, ResourceView } from '../../ui/kit';
import { Checks, statusTone } from './Answer';
import { ScriptsEditor } from './Editor';
import { AddButton, AuthEditor, download, fileName, PairTable, Segments, Switch, type KeepSecret } from './parts';

type Problem = { error: unknown } | null;

// ---- Environments

export function EnvironmentDialog({ environments, selected, session, onForget, onSaved, onClose }: { environments: Environment[]; selected: string; session: Record<string, string>; onForget: () => void; onSaved: (id: string) => Promise<void>; onClose: () => void }) {
  const { t } = useLanguage();
  const [id, setId] = useState(selected);
  const current = environments.find(item => item.id === id);
  return <Modal wide title={t('Environments and variables', 'Môi trường và biến')} onClose={onClose}>
    <p>{t('A variable such as {{baseUrl}} lets the same request run against development, test or staging.', 'Biến như {{baseUrl}} giúp cùng một request chạy được trên môi trường phát triển, kiểm thử hay staging.')}</p>
    <Field label={t('Environment', 'Môi trường')}><select value={id} onChange={event => setId(event.target.value)}><option value="">{t('New environment…', 'Môi trường mới…')}</option>{environments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
    <EnvironmentForm key={`${id} ${current?.revision}`} environment={current} onSaved={async saved => { await onSaved(saved); setId(saved); }} onRemoved={async () => { await onSaved(''); setId(''); }} />
    {Object.keys(session).length > 0 && <details className="n52-details"><summary>{t(`Values kept in this tab (${Object.keys(session).length})`, `Giá trị đang giữ trong tab này (${Object.keys(session).length})`)}</summary>
      <dl className="n52-facts">{Object.entries(session).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value.length > 60 ? `${value.slice(0, 60)}…` : value}</dd></div>)}</dl><button type="button" className="n52-btn" onClick={onForget}>{t('Forget them', 'Xóa các giá trị này')}</button></details>}
  </Modal>;
}
function EnvironmentForm({ environment, onSaved, onRemoved }: { environment?: Environment; onSaved: (id: string) => Promise<void>; onRemoved: () => Promise<void> }) {
  const { t } = useLanguage();
  const [name, setName] = useState(environment?.name ?? '');
  const [rows, setRows] = useState<Variable[]>(environment?.variables ?? [{ name: 'baseUrl', value: '', secret: false }]);
  const [secrets, setSecrets] = useState<Record<number, string>>({});
  const [state, setState] = useState<{ busy?: boolean; done?: boolean; error?: unknown }>({});
  const list = [...rows, { name: '', value: '', secret: false }];
  const set = (index: number, change: Partial<Variable>) => { setState({}); setRows(index === rows.length ? [...rows, { ...list[index], ...change }] : rows.map((item, at) => at === index ? { ...item, ...change } : item)); };
  async function act(work: () => Promise<void>) { setState({ busy: true }); try { await work(); setState({ done: true }); } catch (error) { setState({ error }); } }
  return <form className="n52-stack" onSubmit={event => { event.preventDefault(); void act(async () => {
    const kept = rows.map((item, index) => ({ ...item, name: item.name.trim(), secretValue: secrets[index] })).filter(item => item.name);
    const saved = await saveEnvironment(environment?.id ?? null, { name: name.trim(), revision: environment?.revision, variables: kept.map(item => ({ name: item.name, value: item.secret ? '' : item.value, secret: item.secret })),
      secrets: Object.fromEntries(kept.filter(item => item.secret && item.secretValue).map(item => [item.name, item.secretValue])) });
    await onSaved(saved.id);
  }); }}>
    <Field label={t('Name', 'Tên')}><input required maxLength={200} value={name} placeholder={t('Test server', 'Máy chủ kiểm thử')} onChange={event => { setState({}); setName(event.target.value); }} /></Field>
    <div className="n52-pairs">{list.map((row, index) => <div key={index} className="n52-pair n52-variable">
      <input value={row.name} aria-label={t(`Variable, row ${index + 1}`, `Tên biến, dòng ${index + 1}`)} placeholder={index === rows.length ? t('Add a variable…', 'Thêm biến…') : ''} spellCheck={false} onChange={event => set(index, { name: event.target.value })} />
      {row.secret ? <input type="password" autoComplete="new-password" value={secrets[index] ?? ''} aria-label={t(`Secret value, row ${index + 1}`, `Giá trị bí mật, dòng ${index + 1}`)} placeholder={environment?.filled.includes(row.name) ? t('Saved for you; leave empty to keep', 'Bạn đã lưu, để trống nếu không đổi') : t('Your value, stored encrypted', 'Giá trị của bạn, được mã hóa')} onChange={event => { setState({}); setSecrets({ ...secrets, [index]: event.target.value }); }} />
        : <input value={row.value} aria-label={t(`Value, row ${index + 1}`, `Giá trị, dòng ${index + 1}`)} spellCheck={false} onChange={event => set(index, { value: event.target.value })} />}
      <label className="n52-check"><input type="checkbox" checked={row.secret} disabled={index === rows.length} onChange={event => { if (event.target.checked && row.value) setSecrets({ ...secrets, [index]: row.value }); set(index, { secret: event.target.checked, value: '' }); }} /><span>{t('Secret', 'Bí mật')}</span></label>
      <button type="button" className="n52-icon-btn" disabled={index === rows.length} aria-label={t(`Remove row ${index + 1}`, `Xóa dòng ${index + 1}`)} onClick={() => { setState({}); setRows(rows.filter((_, at) => at !== index)); setSecrets(Object.fromEntries(Object.entries(secrets).filter(([at]) => Number(at) !== index).map(([at, value]) => [Number(at) > index ? Number(at) - 1 : Number(at), value]))); }}><Trash2 size={18} aria-hidden /></button>
    </div>)}</div>
    <p className="n52-note">{t('Ordinary values are shared with your team. A secret value is encrypted, used only for you and never shown again.', 'Giá trị thường được dùng chung trong nhóm. Giá trị bí mật được mã hóa, chỉ dùng cho riêng bạn và không hiển thị lại.')}</p>
    {state.error !== undefined && <RequestError error={state.error} />}
    <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={state.busy}>{t('Save environment', 'Lưu môi trường')}</button>
      {environment && <><button type="button" className="n52-btn" onClick={() => download(`${fileName(environment.name)}.postman_environment.json`, JSON.stringify(writePostmanEnvironment(environment), null, 2))}>{t('Export', 'Xuất')}</button>
        <button type="button" className="n52-btn" disabled={state.busy} onClick={() => { if (confirm(t(`Delete the environment "${environment.name}" for everyone?`, `Xóa môi trường "${environment.name}" với mọi người?`))) void act(async () => { await removeEnvironment(environment.id); await onRemoved(); }); }}>{t('Delete', 'Xóa')}</button></>}
      {state.done && <span role="status">{t('Saved', 'Đã lưu')}</span>}</div>
  </form>;
}

// ---- Import

export function ImportDialog({ onRequest, onCollection, onEnvironment, onRestored, onClose }: { onRequest: (request: ApiRequest) => void; onCollection: (id: string) => Promise<void>; onEnvironment: (id: string) => Promise<void>; onRestored: () => Promise<void>; onClose: () => void }) {
  const { lang, t } = useLanguage();
  const [text, setText] = useState('');
  const [state, setState] = useState<{ busy?: boolean; done?: string; error?: unknown; wrong?: string }>({});
  async function read(content: string, name: string) {
    setState({ busy: true });
    try {
      if (/^\s*curl/i.test(content)) { onRequest(readCurl(content)); onClose(); return; }
      let document: unknown;
      try { document = /\.ya?ml$/i.test(name) || /^\s*openapi:/m.test(content.slice(0, 500)) ? (await import('yaml')).parse(content) : JSON.parse(content.replace(/^\ufeff/, '')); }
      catch { setState({ wrong: t('This is neither a cURL command nor a readable JSON or YAML file.', 'Đây không phải lệnh cURL, cũng không phải tệp JSON hay YAML đọc được.') }); return; }
      if (isBackup(document)) {
        const backup = backupSchema.safeParse(document);
        if (!backup.success) { setState({ wrong: t('This backup file is damaged or was changed by hand. Nothing was restored.', 'Tệp sao lưu bị hỏng hoặc đã bị sửa tay. Chưa khôi phục gì.') }); return; }
        await restore(backup.data);
        return;
      }
      if (isPostmanEnvironment(document)) {
        const read = readPostmanEnvironment(document);
        await onEnvironment((await saveEnvironment(null, read)).id);
        setState({ done: t(`Environment "${read.name}" added with ${read.variables.length} variables.`, `Đã thêm môi trường "${read.name}" với ${read.variables.length} biến.`) });
        return;
      }
      if (isPostmanCollection(document)) {
        const read = readPostmanCollection(document);
        await onCollection((await addCollection(read.collection)).id);
        const notes = [read.dropped && t(`${read.dropped} saved passwords or tokens were left out; enter them as secret variables.`, `Đã bỏ ${read.dropped} mật khẩu hoặc token lưu sẵn trong tệp; hãy nhập lại bằng biến bí mật.`), read.skipped && t(`${read.skipped} items could not be read.`, `${read.skipped} mục không đọc được.`)].filter(Boolean).join(' ');
        setState({ done: `${t(`Collection "${read.collection.name}" added.`, `Đã thêm bộ sưu tập "${read.collection.name}".`)} ${notes}` });
        return;
      }
      const operations = readOpenApi(document);
      const { info, servers } = document as { info?: { title?: unknown }; servers?: { url?: unknown }[] };
      const title = typeof info?.title === 'string' ? info.title : '';
      // The path of the server is already part of every operation.
      const origin = URL.parse(String(servers?.[0]?.url ?? ''))?.origin;
      const address = origin && origin !== 'null' ? origin : '';
      await onCollection((await addCollection(fromOperations(title || name.replace(/\.\w+$/, '') || 'OpenAPI', address, operations))).id);
      setState({ done: t(`${operations.length} requests were made from the description. Set {{baseUrl}} to the address of your API.`, `Đã tạo ${operations.length} request từ tài liệu. Hãy đặt {{baseUrl}} là địa chỉ API của bạn.`) });
    } catch (error) {
      setState(error instanceof ConvertError || error instanceof SpecError ? { wrong: serverText(error.message, lang) } : { error });
    }
  }
  // Restoring only adds. What has the same name as something present is marked.
  async function restore(backup: Backup) {
    const free = (name: string, taken: Set<string>) => taken.has(name) ? `${name.slice(0, 180)} (${t('restored', 'khôi phục')})` : name;
    let collections = 0;
    let environments = 0;
    let present = 0;
    try {
      const existing = await fetchCollections();
      const names = new Set(existing.map(entry => entry.name));
      collection: for (const saved of backup.collections) {
        for (const entry of existing) if (entry.name === saved.name && alreadyThere(saved, await fetchCollection(entry.id))) { present++; continue collection; }
        await addCollection({ ...saved, name: free(saved.name, names) });
        collections++;
      }
      const current = await fetchEnvironments();
      const known = new Set(current.map(entry => entry.name));
      for (const saved of backup.environments) {
        if (current.some(entry => entry.name === saved.name && entry.variables.map(item => `${item.name}=${item.secret ? '' : item.value}`).join() === saved.variables.map(item => `${item.name}=${item.value}`).join())) { present++; continue; }
        await saveEnvironment(null, { name: free(saved.name, known), variables: saved.variables, secrets: {} });
        environments++;
      }
    } finally {
      if (collections || environments) await onRestored();
    }
    setState({ done: t(`Restored ${collections} collection(s) and ${environments} environment(s); ${present} unchanged one(s) were left as they are.${collections + environments ? ' Enter their secret values again.' : ''}`, `Đã khôi phục ${collections} bộ sưu tập và ${environments} môi trường; bỏ qua ${present} mục vẫn còn nguyên.${collections + environments ? ' Hãy nhập lại giá trị bí mật cho mục vừa khôi phục.' : ''}`) });
  }
  return <Modal title={t('Import', 'Nhập')} onClose={onClose}>
    <p>{t('An N5.2 backup, Postman collections and environments, OpenAPI 3 (JSON, YAML) or a cURL command.', 'Tệp sao lưu N5.2, Postman Collection và Environment, OpenAPI 3 (JSON, YAML) hoặc một lệnh cURL.')}</p>
    <Field label={t('Choose a file', 'Chọn tệp')}><input type="file" accept=".json,.yaml,.yml" disabled={state.busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void file.text().then(content => read(content, file.name)); }} /></Field>
    <Field label={t('Or paste here', 'Hoặc dán vào đây')}><textarea rows={5} value={text} spellCheck={false} placeholder={"curl 'https://…'"} onChange={event => setText(event.target.value)} /></Field>
    {state.wrong && <p role="alert" className="n52-notice n52-notice-error">{state.wrong}</p>}
    {state.error !== undefined && <RequestError error={state.error} />}
    {state.done && <p role="status" className="n52-notice">{state.done}</p>}
    <div className="n52-actions"><button type="button" className="n52-btn n52-btn-primary" disabled={!text.trim() || state.busy} onClick={() => void read(text, '')}>{t('Import the text', 'Nhập nội dung đã dán')}</button>{state.done && <button type="button" className="n52-btn" onClick={onClose}>{t('Close', 'Đóng')}</button>}</div>
  </Modal>;
}

// ---- Settings of a collection or folder

export function SettingsDialog({ collection, folder, onKeep, onSaved, onClose }: { collection: Collection; folder: Item | null; onKeep: KeepSecret; onSaved: () => Promise<void>; onClose: () => void }) {
  const { t } = useLanguage();
  const source = folder ?? collection;
  const [name, setName] = useState(source.name);
  const [definition, setDefinition] = useState(source.definition as Shared);
  const [variables, setVariables] = useState(collection.variables);
  const [section, setSection] = useState<'auth' | 'variables' | 'scripts' | 'docs'>('auth');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  async function save() {
    setBusy(true);
    try {
      if (folder) await changeItem(folder.id, { name: name.trim(), definition, revision: folder.revision });
      else await changeCollection(collection.id, { name: name.trim(), definition, variables: variables.filter(item => item.name.trim()), revision: collection.revision });
      await onSaved();
      onClose();
    } catch (error) { setProblem({ error }); setBusy(false); }
  }
  return <Modal wide title={folder ? t('Folder settings', 'Cài đặt thư mục') : t('Collection settings', 'Cài đặt bộ sưu tập')} onClose={onClose}>
    <Field label={t('Name', 'Tên')}><input required maxLength={200} value={name} onChange={event => setName(event.target.value)} /></Field>
    <Segments label={t('Settings', 'Cài đặt')} value={section} onChange={setSection} options={[{ id: 'auth', label: t('Authorization', 'Xác thực') }, ...folder ? [] : [{ id: 'variables' as const, label: t('Variables', 'Biến'), count: variables.length }], { id: 'scripts', label: 'Script' }, { id: 'docs', label: t('Notes', 'Ghi chú') }]} />
    {section === 'auth' && <><p className="n52-note">{t('Requests inside use this unless they have their own.', 'Các request bên trong dùng cách xác thực này, trừ khi tự khai báo riêng.')}</p><AuthEditor auth={definition.auth} inheritable={Boolean(folder)} onChange={auth => setDefinition({ ...definition, auth })} onKeep={onKeep} /></>}
    {section === 'variables' && <PairTable label={t('Variables', 'Biến')} rows={variables.map(item => ({ key: item.name, value: item.value, enabled: true }))} onChange={rows => setVariables(rows.map(row => ({ name: row.key, value: row.value, secret: false })))} hint={t('Shared with your team. Put passwords and tokens into an environment as secret variables.', 'Dùng chung trong nhóm. Mật khẩu và token hãy để trong môi trường, dạng biến bí mật.')} />}
    {section === 'scripts' && <ScriptsEditor before={definition.before} after={definition.after} onChange={change => setDefinition({ ...definition, ...change })} />}
    {section === 'docs' && <textarea className="n52-code-area n52-plain-area" rows={8} aria-label={t('Notes', 'Ghi chú')} value={definition.docs} onChange={event => setDefinition({ ...definition, docs: event.target.value })} />}
    {problem && <RequestError error={problem.error} />}
    <div className="n52-actions"><button type="button" className="n52-btn n52-btn-primary" disabled={busy || !name.trim()} onClick={() => void save()}>{t('Save', 'Lưu')}</button><button type="button" className="n52-btn" onClick={onClose}>{t('Cancel', 'Hủy')}</button></div>
  </Modal>;
}

// ---- Code

export function CodeDialog({ request, auth, lookup, onClose }: { request: ApiRequest; auth: RequestAuth; lookup: (name: string) => string | undefined; onClose: () => void }) {
  const { lang, t } = useLanguage();
  const [language, setLanguage] = useState<typeof languages[number]>('cURL');
  const [copied, setCopied] = useState(false);
  let code = '';
  let problem = '';
  try { code = codeFor(language, request, auth, lookup); } catch (error) { problem = serverText(error instanceof Error ? error.message : '', lang); }
  return <Modal wide title={t('Code for this request', 'Mã nguồn cho request này')} onClose={onClose}>
    <Segments label={t('Language', 'Ngôn ngữ')} value={language} onChange={next => { setLanguage(next); setCopied(false); }} options={languages.map(id => ({ id, label: id }))} />
    {problem ? <p role="alert" className="n52-notice n52-notice-error">{problem}</p> : <pre className="n52-body" tabIndex={0}>{code}</pre>}
    <p className="n52-note">{t('Secret variables stay as {{name}}; put your own value there.', 'Biến bí mật được giữ dạng {{tên}}, bạn tự thay giá trị vào.')}</p>
    <div className="n52-actions"><button type="button" className="n52-btn n52-btn-primary" disabled={!code} onClick={() => void navigator.clipboard.writeText(code).then(() => setCopied(true))}><Copy size={18} aria-hidden />{copied ? t('Copied', 'Đã chép') : t('Copy', 'Chép')}</button></div>
  </Modal>;
}

// ---- Security tests from a collection

export function SecurityDialog({ collection, onClose }: { collection: Collection; onClose: () => void }) {
  const { t } = useLanguage();
  const targets = useResource<Target[]>(fetchTargets);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>(null);
  async function use(version: string) {
    setBusy(true);
    try { await importSpec(version, `${fileName(collection.name)}.json`, writePostmanCollection(collection)); onClose(); go('check', version); } catch (error) { setProblem({ error }); setBusy(false); }
  }
  return <Modal title={t('Security test from this collection', 'Kiểm thử bảo mật từ bộ sưu tập này')} onClose={onClose}>
    <p>{t('The list of operations goes to the security check, which then tries to read the data of user B as user A. Choose the application it belongs to.', 'Danh sách thao tác sẽ được đưa sang phần kiểm thử bảo mật, nơi hệ thống dùng người dùng A thử đọc dữ liệu của người dùng B. Hãy chọn ứng dụng tương ứng.')}</p>
    <ResourceView state={targets.state} reload={targets.reload}>{list => <div className="n52-actions">{list.flatMap(target => target.versions.map(version => <button key={version.id} type="button" className="n52-btn" disabled={busy} onClick={() => void use(version.id)}>{target.name} · {version.version_label}</button>))}
      <a className="n52-link" href={link('check', 'new')} onClick={onClose}>{t('Add an application first', 'Thêm ứng dụng mới')}</a></div>}</ResourceView>
    <p className="n52-note">{t('It replaces the description that this version has now.', 'Tài liệu hiện có của phiên bản đó sẽ được thay thế.')}</p>
    {problem && <RequestError error={problem.error} />}
  </Modal>;
}

// ---- Running a whole collection

const inOrder = (collection: Collection, parent: string | null = null, depth = 0): { item: Item; depth: number }[] =>
  collection.items.filter(item => item.parent_id === parent).flatMap(item => [{ item, depth }, ...inOrder(collection, item.id, depth + 1)]);
export function RunnerDialog({ collection, start, newSession, tools, onClose }: { collection: Collection; start: string | null; newSession: () => Session; tools: (signal: AbortSignal) => Tools; onClose: () => void }) {
  const { lang, t } = useLanguage();
  const [from, setFrom] = useState(start ?? '');
  const [iterations, setIterations] = useState('1');
  const [delay, setDelay] = useState('0');
  const [bail, setBail] = useState(false);
  const [data, setData] = useState<{ name: string; rows: Record<string, string>[] } | null>(null);
  const [wrong, setWrong] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [state, setState] = useState<'ready' | 'running' | 'done' | 'stopped'>('ready');
  const [problem, setProblem] = useState<Problem>(null);
  const controller = useRef<AbortController | null>(null);
  const items = requestsIn(collection, from || null);
  const total = items.length * (Number(iterations) || 1);
  const failed = results.filter(item => !item.passed).length;
  async function run() {
    const signal = (controller.current = new AbortController()).signal;
    setResults([]);
    setProblem(null);
    setState('running');
    try {
      await runAll({ collection, items, session: newSession(), tools: tools(signal), rows: data?.rows, iterations: Number(iterations) || 1, delay: Number(delay) || 0, bail, signal, onResult: result => setResults(list => [...list, result]) });
      setState(signal.aborted ? 'stopped' : 'done');
    } catch (error) {
      setState('stopped');
      if (!signal.aborted) setProblem({ error });
    }
  }
  const running = state === 'running';
  const report = { collection: collection.name, results: results.map(({ response, ...result }) => ({ ...result, url: response?.sent.url ?? result.url, status: response?.status ?? null, time: response?.time ?? null })) };
  return <Modal wide title={`${t('Run', 'Chạy')}: ${collection.name}`} onClose={() => { controller.current?.abort(); onClose(); }}>
    <form className="n52-stack" onSubmit={event => { event.preventDefault(); if (running) controller.current?.abort(); else void run(); }}>
      <div className="n52-grid">
        <Field label={t('What to run', 'Chạy phần nào')}><select value={from} disabled={running} onChange={event => setFrom(event.target.value)}><option value="">{t('Everything', 'Tất cả')}</option>{inOrder(collection).map(({ item, depth }) => <option key={item.id} value={item.id}>{'\u2003'.repeat(depth)}{item.kind === 'folder' ? '▸ ' : ''}{item.name}</option>)}</select></Field>
        <Field label={t('How many times', 'Số lần chạy')}><input type="number" min={1} max={1000} required value={iterations} disabled={running} onChange={event => setIterations(event.target.value)} /></Field>
        <Field label={t('Pause between requests (ms)', 'Nghỉ giữa hai request (ms)')}><input type="number" min={0} max={60000} required value={delay} disabled={running} onChange={event => setDelay(event.target.value)} /></Field>
        <Field label={t('Data file (CSV or JSON)', 'Tệp dữ liệu (CSV hoặc JSON)')}><input type="file" accept=".csv,.json" disabled={running} onChange={event => { const file = event.target.files?.[0]; setWrong(''); setData(null); if (file) void file.text().then(text => { const rows = readRows(text, file.name); if (!rows.length) throw new Error(); setData({ name: file.name, rows }); setIterations(String(rows.length)); }).catch(() => setWrong(t('The data file cannot be read.', 'Không đọc được tệp dữ liệu.'))); }} /></Field>
      </div>
      {data && <p className="n52-note">{t(`${data.rows.length} rows; each run uses one, with {{${Object.keys(data.rows[0])[0]}}} and so on.`, `${data.rows.length} dòng, mỗi lần chạy dùng một dòng, ví dụ {{${Object.keys(data.rows[0])[0]}}}.`)}</p>}
      {wrong && <p role="alert" className="n52-notice n52-notice-error">{wrong}</p>}
      <Switch checked={bail} onChange={setBail}>{t('Stop at the first failure', 'Dừng khi gặp lỗi đầu tiên')}</Switch>
      <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={!items.length}>{running ? t('Stop', 'Dừng') : results.length ? t('Run again', 'Chạy lại') : t(`Run ${total} requests`, `Chạy ${total} request`)}</button>
        {!running && results.length > 0 && <><button type="button" className="n52-btn" onClick={() => download(`${fileName(collection.name)}.xml`, toJUnit(collection.name, results), 'application/xml')}>{t('JUnit report', 'Báo cáo JUnit')}</button><button type="button" className="n52-btn" onClick={() => download(`${fileName(collection.name)}-results.json`, JSON.stringify(report, null, 2))}>{t('JSON report', 'Báo cáo JSON')}</button></>}</div>
    </form>
    {problem && <RequestError error={problem.error} />}
    {(running || results.length > 0) && <div className="n52-stack" aria-live="polite">
      <progress className="n52-meter" max={total} value={results.length} aria-label={t('Progress', 'Tiến độ')} />
      <p><strong>{state === 'done' ? failed ? t(`Done: ${failed} of ${results.length} failed`, `Đã xong: ${failed}/${results.length} request không đạt`) : t(`Done: all ${results.length} passed`, `Đã xong: cả ${results.length} request đều đạt`) : state === 'stopped' ? t('Stopped', 'Đã dừng') : t(`Running ${results.length}/${total}…`, `Đang chạy ${results.length}/${total}…`)}</strong></p>
      <ul className="n52-run-list">{results.slice(-500).map((result, index) => <li key={index}><details className="n52-details" open={!result.passed && results.length <= 20}><summary><Badge tone={result.passed ? 'n52-pass' : 'n52-fail'}>{result.passed ? t('Passed', 'Đạt') : t('Failed', 'Lỗi')}</Badge> {result.name}{Number(iterations) > 1 && ` #${result.iteration + 1}`}
        {result.response && <> <Badge tone={statusTone(result.response.status)}>{result.response.status}</Badge> {result.response.time} ms</>}</summary>{result.problem && <p>{serverText(result.problem, lang)}</p>}<Checks tests={result.tests} logs={result.logs} /></details></li>)}</ul></div>}
    {!items.length && <EmptyState>{t('There is no request here yet.', 'Phần này chưa có request nào.')}</EmptyState>}
  </Modal>;
}
export { AddButton };
