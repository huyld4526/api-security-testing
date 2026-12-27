import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Code2, FileInput, History, Plus, Save, Settings2, X } from 'lucide-react';
import { capture } from '../../../../shared/client/checks.ts';
import { writePostmanCollection } from '../../../../shared/client/convert.ts';
import { blankRequest, blankShared, requestSchema, withoutSecrets, type ApiRequest, type Collection, type Item, type NewItem, type OAuth } from '../../../../shared/client/model.ts';
import { effectiveAuth, execute, newSession, parentsOf, visible, type Result, type Session } from '../../../../shared/client/run.ts';
import { ApiError } from '../../lib/api';
import { addCollection, addItem, changeItem, clearHistory, clientTools, fetchCollection, fetchCollections, fetchEnvironments, fetchHistory, moveItem, removeCollection, removeItem, saveEnvironment, startOAuth } from '../../lib/client';
import { useLanguage } from '../../lib/i18n';
import { formatDate, useResource } from '../../lib/resource';
import { useCan, useUser } from '../../lib/session';
import { Badge, EmptyState, Field, Modal, RequestError, ResourceView } from '../../ui/kit';
import { Answer, statusTone } from './Answer';
import { CodeDialog, EnvironmentDialog, ImportDialog, RunnerDialog, SecurityDialog, SettingsDialog } from './dialogs';
import { RequestEditor } from './Editor';
import { download, fileName, NameDialog, Segments } from './parts';
import { ItemMenu, Tree, type TreeAction } from './Tree';

type Tab = { key: string; name: string; draft: ApiRequest; item: string | null; collection: string | null; revision: number; saved: string | null };
type Values = Record<string, string | null>;
type Dialog = { kind: 'environments' | 'import' | 'collection' | 'history' | 'code' | 'save' | 'conflict' } | { kind: 'folder' | 'request' | 'rename' | 'settings' | 'run'; item: Item | null; collection: string } | { kind: 'security'; collection: string };

const same = (request: ApiRequest) => JSON.stringify(withoutSecrets(request).request);
const newTab = (draft = blankRequest(), name = ''): Tab => ({ key: crypto.randomUUID(), name, draft, item: null, collection: null, revision: 0, saved: null });
const isChanged = (tab: Tab) => tab.saved === null ? Boolean(tab.draft.url) : tab.saved !== same(tab.draft);

// Open tabs survive a reload. Typed credentials and files do not.
function readTabs(key: string): { tabs: Tab[]; active: string; environment: string } {
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? '') as { tabs: Tab[]; active: string; environment: string };
    const tabs = stored.tabs.filter(tab => typeof tab.key === 'string' && requestSchema.safeParse(tab.draft).success);
    if (tabs.length) return { tabs, active: tabs.some(tab => tab.key === stored.active) ? stored.active : tabs[0].key, environment: String(stored.environment ?? '') };
  } catch { /* nothing stored, or from an older version */ }
  const tab = newTab();
  return { tabs: [tab], active: tab.key, environment: '' };
}

export function Client() {
  const { t } = useLanguage();
  const user = useUser();
  const canEdit = useCan('ANALYST');
  const storage = `n52-client-${user.id}`;
  const [start] = useState(() => readTabs(storage));
  const [tabs, setTabs] = useState(start.tabs);
  const [activeKey, setActiveKey] = useState(start.active);
  const [environmentId, setEnvironmentId] = useState(start.environment);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [collections, setCollections] = useState<Record<string, Collection>>({});
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [answers, setAnswers] = useState<Record<string, Result>>({});
  const [running, setRunning] = useState<Record<string, AbortController>>({});
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  // What scripts and "keep a value" changed. Lives in this browser tab and is never saved.
  const kept = useRef<{ environment: Record<string, Values>; collection: Record<string, Values>; globals: Values; cookies: Session['cookies'] }>({ environment: {}, collection: {}, globals: {}, cookies: [] });
  const [keptVersion, setKeptVersion] = useState(0);
  const list = useResource(fetchCollections);
  const environments = useResource(fetchEnvironments);

  const active = tabs.find(tab => tab.key === activeKey) ?? tabs[0];
  const collection = active.collection ? collections[active.collection] ?? null : null;
  const item = collection?.items.find(entry => entry.id === active.item) ?? null;
  const allEnvironments = environments.state.status === 'ready' ? environments.state.data : [];
  const environment = allEnvironments.find(entry => entry.id === environmentId);
  const inherited = effectiveAuth(active.draft.auth, parentsOf(collection, item), collection);

  useEffect(() => {
    try { localStorage.setItem(storage, JSON.stringify({ tabs: tabs.map(tab => ({ ...tab, draft: withoutSecrets(tab.draft).request })), active: active.key, environment: environmentId })); }
    catch { /* The browser refuses or is full; the open tabs still work. */ }
  }, [storage, tabs, active.key, environmentId]);

  const load = useCallback(async (id: string) => {
    const found = await fetchCollection(id);
    setCollections(all => ({ ...all, [id]: found }));
    return found;
  }, []);
  // A tab restored from the last visit needs its collection for authorization and variables.
  const needed = [...new Set(tabs.map(tab => tab.collection).filter(id => id !== null))].filter(id => !collections[id]).join();
  useEffect(() => {
    for (const id of needed.split(',').filter(Boolean)) load(id).catch(error => {
      // The collection is gone: the request stays open as an unsaved one.
      if (error instanceof ApiError && error.status === 404) setTabs(all => all.map(tab => tab.collection === id ? { ...tab, collection: null, item: null, saved: null } : tab));
    });
  }, [needed, load]);

  const update = (key: string, change: Partial<Tab>) => setTabs(all => all.map(tab => tab.key === key ? { ...tab, ...change } : tab));
  const show = (tab: Tab) => { setTabs(all => all.length === 1 && !all[0].draft.url && !all[0].item ? [tab] : [...all, tab]); setActiveKey(tab.key); };
  function openItem(entry: Item) {
    if (entry.kind !== 'request') return;
    const known = tabs.find(tab => tab.item === entry.id);
    if (known) { setActiveKey(known.key); return; }
    show({ ...newTab(entry.definition, entry.name), item: entry.id, collection: entry.collection_id, revision: entry.revision, saved: same(entry.definition) });
  }
  function close(tab: Tab) {
    if (isChanged(tab) && !confirm(t(`"${tab.name || tab.draft.url}" has unsaved changes. Close it anyway?`, `"${tab.name || tab.draft.url}" có thay đổi chưa lưu. Vẫn đóng?`))) return;
    running[tab.key]?.abort();
    const rest = tabs.filter(entry => entry.key !== tab.key);
    const next = rest.length ? rest : [newTab()];
    setTabs(next);
    if (activeKey === tab.key) setActiveKey(next[Math.max(0, tabs.indexOf(tab) - 1)]?.key ?? next[0].key);
  }

  // ---- Variables

  const apply = (base: Record<string, string>, changes: Values = {}) => Object.fromEntries(Object.entries({ ...base, ...changes }).filter((entry): entry is [string, string] => entry[1] !== null));
  const plain = (variables: { name: string; value: string; secret: boolean }[] = []) => Object.fromEntries(variables.filter(entry => !entry.secret).map(entry => [entry.name, entry.value]));
  const sessionFor = useCallback((source: Collection | null): Session => {
    const session = newSession(apply(plain(environment?.variables), kept.current.environment[environmentId]), apply(plain(source?.variables), kept.current.collection[source?.id ?? '']));
    session.scopes.globals = apply({}, kept.current.globals);
    session.cookies = kept.current.cookies;
    return session;
  // The version stands for the content of the ref.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [environment, environmentId, keptVersion]);
  function keep(session: Session, source: Collection | null) {
    const changes = (base: Record<string, string>, now: Record<string, string>): Values => ({ ...Object.fromEntries(Object.entries(now).filter(([name, value]) => base[name] !== value)), ...Object.fromEntries(Object.keys(base).filter(name => !(name in now)).map(name => [name, null])) });
    kept.current.environment[environmentId] = changes(plain(environment?.variables), session.scopes.environment);
    kept.current.collection[source?.id ?? ''] = changes(plain(source?.variables), session.scopes.collection);
    kept.current.globals = session.scopes.globals;
    kept.current.cookies = session.cookies;
    setKeptVersion(version => version + 1);
  }
  const values = useMemo(() => visible(sessionFor(collection).scopes), [sessionFor, collection]);
  const secretNames = useMemo(() => new Set(environment?.filled ?? []), [environment]);
  const isSecret = useCallback((name: string) => secretNames.has(name) && !(name in values), [secretNames, values]);
  const lookup = useCallback((name: string) => values[name] ?? (secretNames.has(name) ? `{{${name}}}` : undefined), [values, secretNames]);
  // For code to copy: secrets stay as names.
  const openLookup = useCallback((name: string) => values[name], [values]);

  async function keepSecret(suggested: string, value: string) {
    const base = environment ?? null;
    const taken = new Set(base?.variables.map(entry => entry.name));
    let name = suggested;
    for (let number = 2; taken.has(name); number++) name = `${suggested}_${number}`;
    const saved = await saveEnvironment(base?.id ?? null, { name: base?.name ?? t('My environment', 'Môi trường của tôi'), revision: base?.revision, variables: [...base?.variables ?? [], { name, value: '', secret: true }], secrets: { [name]: value } });
    environments.setState({ status: 'ready', data: [...allEnvironments.filter(entry => entry.id !== saved.id), saved] });
    setEnvironmentId(saved.id);
    return name;
  }

  // ---- Sending

  async function sendNow() {
    const { key, name, draft } = active;
    if (!canEdit || running[key]) return;
    const controller = new AbortController();
    setRunning(all => ({ ...all, [key]: controller }));
    setProblem(null);
    const session = sessionFor(collection);
    try {
      const result = await execute({ request: draft, name: name || draft.url, item, collection }, session, clientTools(environment?.id ?? null, true, controller.signal));
      if (!controller.signal.aborted) { setAnswers(all => ({ ...all, [key]: result })); keep(session, collection); }
    } catch (error) {
      if (!controller.signal.aborted) setProblem({ error });
    } finally {
      setRunning(({ [key]: _, ...rest }) => rest);
    }
  }
  async function signIn(auth: OAuth) {
    // Opened at once, before anything is awaited, or the browser blocks it.
    const popup = window.open('', 'n52-oauth', 'width=560,height=720');
    const answer = await startOAuth(auth, values, environment?.id ?? null).catch(error => { popup?.close(); throw error; });
    if ('problem' in answer) { popup?.close(); throw new ApiError(422, answer.problem); }
    if (!popup) throw new ApiError(422, t('The browser blocked the window. Allow pop-ups for this page.', 'Trình duyệt đã chặn cửa sổ. Hãy cho phép cửa sổ bật lên ở trang này.'));
    const channel = new BroadcastChannel('n52-oauth');
    try {
      await new Promise<void>((done, fail) => {
        const timer = setTimeout(() => fail(new ApiError(422, t('The sign-in was not finished within 5 minutes.', 'Chưa hoàn tất đăng nhập trong 5 phút.'))), 300_000);
        channel.onmessage = event => { clearTimeout(timer); if (event.data?.ok) done(); else fail(new ApiError(422, t('The sign-in did not succeed. See the other window.', 'Đăng nhập không thành công. Xem chi tiết ở cửa sổ kia.'))); };
        popup.location.href = answer.url;
      });
    } finally { channel.close(); }
  }

  // ---- Saving

  const say = (text: string) => { setNotice(text); window.setTimeout(() => setNotice(current => current === text ? '' : current), 4000); };
  async function save() {
    if (!canEdit || saving) return;
    if (!active.item || !active.collection) { setDialog({ kind: 'save' }); return; }
    setSaving(true);
    setProblem(null);
    const { key, draft, name } = active;
    try {
      const saved = await changeItem(active.item, { name: name || draft.url || 'Request', definition: withoutSecrets(draft).request, revision: active.revision });
      update(key, { revision: saved.revision, saved: same(draft) });
      say(withoutSecrets(draft).dropped ? t('Saved. Typed passwords or tokens were left out.', 'Đã lưu. Mật khẩu hoặc token gõ trực tiếp không được lưu.') : t('Saved', 'Đã lưu'));
      await load(active.collection);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setDialog({ kind: 'conflict' }); else setProblem({ error });
    } finally { setSaving(false); }
  }
  async function saveAs(target: string, parent: string | null, name: string) {
    const { key, draft } = active;
    const id = target || (await addCollection({ name: t('My collection', 'Bộ sưu tập của tôi'), definition: { ...blankShared(), auth: { type: 'none' } }, variables: [], items: [] })).id;
    const added = await addItem(id, parent, { kind: 'request', name, definition: withoutSecrets(draft).request });
    await load(id);
    list.setState({ status: 'ready', data: await fetchCollections() });
    setOpen(all => new Set(all).add(id));
    update(key, { name, item: added.id, collection: id, revision: 1, saved: same(draft) });
    say(t('Saved', 'Đã lưu'));
  }

  // ---- Collections

  const refresh = async (id?: string) => { list.setState({ status: 'ready', data: await fetchCollections() }); if (id) await load(id); };
  const guarded = async (work: () => Promise<unknown>) => { setProblem(null); try { await work(); } catch (error) { setProblem({ error }); } };
  async function toggle(id: string) {
    if (!open.has(id) && !collections[id]) await load(id);
    setOpen(all => { const next = new Set(all); if (!next.delete(id)) next.add(id); return next; });
  }
  const asNew = (source: Collection, entry: Item): NewItem => entry.kind === 'request' ? { kind: 'request', name: entry.name, definition: entry.definition }
    : { kind: 'folder', name: entry.name, definition: entry.definition, items: source.items.filter(child => child.parent_id === entry.id).map(child => asNew(source, child)) };
  async function act(id: string, action: TreeAction, entry: Item | null) {
    const source = collections[id] ?? await load(id);
    switch (action) {
      case 'open': return openItem(entry!);
      case 'export': return download(`${fileName(source.name)}.postman_collection.json`, JSON.stringify(writePostmanCollection(source), null, 2));
      case 'security': return setDialog({ kind: 'security', collection: id });
      case 'run': case 'settings': case 'rename': case 'folder': case 'request': return setDialog({ kind: action, item: entry, collection: id });
      case 'copy': { const copy = asNew(source, entry!); await addItem(id, entry!.parent_id, { ...copy, name: `${copy.name} (2)`.slice(0, 200) }); return refresh(id); }
      case 'up': case 'down': {
        const near = source.items.filter(other => other.parent_id === entry!.parent_id);
        const at = near.indexOf(entry!);
        if (action === 'up' ? at === 0 : at === near.length - 1) return;
        await moveItem(entry!.id, entry!.parent_id, action === 'up' ? near[at - 1].id : near[at + 2]?.id ?? null);
        await load(id);
        return;
      }
      case 'delete': {
        if (!confirm(entry ? t(`Delete "${entry.name}"${entry.kind === 'folder' ? ' and everything in it' : ''} for everyone?`, `Xóa "${entry.name}"${entry.kind === 'folder' ? ' và mọi thứ bên trong' : ''} với mọi người?`) : t(`Delete the collection "${source.name}" with ${source.items.length} items for everyone?`, `Xóa bộ sưu tập "${source.name}" gồm ${source.items.length} mục với mọi người?`))) return;
        if (entry) { await removeItem(entry.id); await refresh(id); } else { await removeCollection(id); setCollections(({ [id]: _, ...rest }) => rest); await refresh(); }
        const still = entry ? new Set((await fetchCollection(id)).items.map(other => other.id)) : new Set<string>();
        // Open tabs keep their content and become unsaved requests.
        setTabs(all => all.map(tab => tab.collection === id && !still.has(tab.item ?? '') ? { ...tab, item: null, collection: null, saved: null } : tab));
        return;
      }
    }
  }

  const keys = useRef({ sendNow, save });
  keys.current = { sendNow, save };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || document.querySelector('dialog[open]')) return;
      if (event.key === 'Enter') { event.preventDefault(); void keys.current.sendNow(); }
      if (event.key.toLowerCase() === 's') { event.preventDefault(); void keys.current.save(); }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
  const unsaved = tabs.some(tab => withoutSecrets(tab.draft).dropped > 0);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const changed = new Set(tabs.filter(tab => tab.item && isChanged(tab)).map(tab => tab.item!));
  const change = (draft: ApiRequest) => update(active.key, { draft });
  const answer = answers[active.key];
  const inDialog = dialog && 'collection' in dialog ? collections[dialog.collection] : undefined;
  return <div className="n52-client">
    <h1 className="n52-sr">{t('Send requests', 'Gửi request')}</h1>
    <aside className="n52-side" aria-label={t('Collections', 'Bộ sưu tập')}>
      <details open className="n52-side-fold"><summary><h2>{t('Collections', 'Bộ sưu tập')}</h2></summary>
        {canEdit && <div className="n52-actions"><button type="button" className="n52-btn" onClick={() => setDialog({ kind: 'collection' })}><Plus size={18} aria-hidden />{t('New', 'Tạo mới')}</button><button type="button" className="n52-btn" onClick={() => setDialog({ kind: 'import' })}><FileInput size={18} aria-hidden />{t('Import', 'Nhập')}</button></div>}
        <input className="n52-search" type="search" value={search} placeholder={t('Find a request', 'Tìm request')} aria-label={t('Find a request', 'Tìm request')} onChange={event => { setSearch(event.target.value); if (event.target.value && list.state.status === 'ready') for (const entry of list.state.data) if (!collections[entry.id]) void load(entry.id).catch(() => {}); }} />
        <ResourceView state={list.state} reload={list.reload}>{all => all.length ? <ul className="n52-collections">{all.map(entry => {
          const loaded = collections[entry.id];
          const shown = open.has(entry.id) || Boolean(search.trim());
          return <li key={entry.id}><div className="n52-tree-row n52-tree-top"><button type="button" className="n52-tree-name" aria-expanded={shown} onClick={() => void guarded(() => toggle(entry.id))}><strong>{entry.name}</strong><span className="n52-count">{entry.requests}</span></button>
            <ItemMenu item={null} collectionName={entry.name} canEdit={canEdit} onAction={(action, target) => void guarded(async () => act(entry.id, action, target))} /></div>
            {shown && loaded && <Tree collection={loaded} active={active.item} changed={changed} canEdit={canEdit} search={search} onAction={(action, target) => void guarded(async () => act(entry.id, action, target))} onMove={(id, parent, before) => void guarded(async () => { await moveItem(id, parent, before); await load(entry.id); })} />}</li>;
        })}</ul> : <EmptyState>{t('No collection yet. Send a request and save it, or import one from Postman.', 'Chưa có bộ sưu tập. Hãy gửi thử một request rồi lưu, hoặc nhập từ Postman.')}</EmptyState>}</ResourceView>
      </details>
    </aside>
    <div className="n52-work">
      <div className="n52-toolbar">
        <Field label={t('Environment', 'Môi trường')}><select value={environment ? environmentId : ''} onChange={event => setEnvironmentId(event.target.value)}><option value="">{t('None', 'Không dùng')}</option>{allEnvironments.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></Field>
        {canEdit && <button type="button" className="n52-btn" onClick={() => setDialog({ kind: 'environments' })}><Settings2 size={18} aria-hidden />{t('Variables', 'Biến')}</button>}
        <button type="button" className="n52-btn" onClick={() => setDialog({ kind: 'history' })}><History size={18} aria-hidden />{t('History', 'Lịch sử')}</button>
      </div>
      <div className="n52-open-tabs" role="tablist" aria-label={t('Open requests', 'Request đang mở')}>{tabs.map(tab => <div key={tab.key} className={tab.key === active.key ? 'n52-current' : ''}>
        <button type="button" role="tab" aria-selected={tab.key === active.key} onClick={() => setActiveKey(tab.key)}><b className={`n52-method-${tab.draft.method.toLowerCase()}`}>{tab.draft.method}</b><span>{tab.name || tab.draft.url || t('New request', 'Request mới')}</span>{isChanged(tab) && <em aria-label={t('not saved', 'chưa lưu')}>•</em>}</button>
        <button type="button" className="n52-icon-btn" aria-label={t(`Close ${tab.name || tab.draft.url}`, `Đóng ${tab.name || tab.draft.url}`)} onClick={() => close(tab)}><X size={18} aria-hidden /></button></div>)}
        <button type="button" className="n52-icon-btn" aria-label={t('New request', 'Request mới')} onClick={() => show(newTab())}><Plus size={20} aria-hidden /></button></div>
      <div className="n52-actions n52-name-row"><input className="n52-name" aria-label={t('Name of the request', 'Tên request')} value={active.name} maxLength={200} placeholder={t('Name this request', 'Đặt tên cho request')} onChange={event => update(active.key, { name: event.target.value, ...active.item && { saved: '' } })} />
        {canEdit && <button type="button" className="n52-btn" disabled={saving || !isChanged(active)} onClick={() => void save()}><Save size={18} aria-hidden />{t('Save', 'Lưu')}</button>}
        <button type="button" className="n52-btn" disabled={!active.draft.url} onClick={() => setDialog({ kind: 'code' })}><Code2 size={18} aria-hidden />{t('Code', 'Mã nguồn')}</button>
        <span role="status">{notice}</span></div>
      {!canEdit && <p className="n52-notice">{t('Your account can look at requests but not send them. Ask an administrator for the ANALYST role.', 'Tài khoản của bạn chỉ xem được, chưa gửi được request. Hãy nhờ quản trị viên cấp vai trò ANALYST.')}</p>}
      <RequestEditor key={active.key} request={active.draft} inherited={inherited} inCollection={Boolean(active.item)} busy={Boolean(running[active.key])} lookup={lookup} isSecret={isSecret} onChange={change} onSend={() => void sendNow()} onStop={() => running[active.key]?.abort()} onKeep={keepSecret} onSignIn={signIn} />
      {problem && <RequestError error={problem.error} />}
      {running[active.key] ? <div className="n52-answer"><span className="XZwAfW_bar n52-progress" /><p role="status">{t('Waiting for the answer…', 'Đang chờ phản hồi…')}</p></div>
        : answer ? <Answer key={`${active.key}${answer.response?.time}${answer.url}`} result={answer}
          onCheck={(path, value) => change({ ...active.draft, checks: [...active.draft.checks, { source: 'body', path, op: 'equals', value, enabled: true }] })}
          onCapture={path => {
            const name = path.match(/[\w-]+(?=\W*$)/)?.[0] ?? 'value';
            const entry = { source: 'body' as const, path, name, enabled: true };
            change({ ...active.draft, captures: [...active.draft.captures, entry] });
            // The value is already here, so it can be used at once.
            const session = sessionFor(collection);
            Object.assign(session.scopes.environment, capture([entry], answer.response!));
            keep(session, collection);
            return name;
          }} />
        : <div className="n52-answer"><EmptyState>{t('The answer appears here. Press Send or Ctrl+Enter.', 'Phản hồi sẽ hiện ở đây. Bấm Gửi hoặc nhấn Ctrl+Enter.')}</EmptyState></div>}
    </div>

    {dialog?.kind === 'environments' && <EnvironmentDialog environments={allEnvironments} selected={environment ? environmentId : ''} session={Object.fromEntries(Object.entries(kept.current.environment[environmentId] ?? {}).filter((entry): entry is [string, string] => entry[1] !== null))} onClose={() => setDialog(null)}
      onForget={() => { kept.current.environment[environmentId] = {}; setKeptVersion(version => version + 1); }} onSaved={async id => { environments.setState({ status: 'ready', data: await fetchEnvironments() }); setEnvironmentId(id); }} />}
    {dialog?.kind === 'import' && <ImportDialog onClose={() => setDialog(null)} onRequest={request => show(newTab(request))} onCollection={async id => { await refresh(id); setOpen(all => new Set(all).add(id)); }} onEnvironment={async id => { environments.setState({ status: 'ready', data: await fetchEnvironments() }); setEnvironmentId(id); }} />}
    {dialog?.kind === 'collection' && <NameDialog title={t('New collection', 'Bộ sưu tập mới')} onClose={() => setDialog(null)} onSave={async name => { const added = await addCollection({ name, definition: { ...blankShared(), auth: { type: 'none' } }, variables: [], items: [] }); await refresh(added.id); setOpen(all => new Set(all).add(added.id)); }} />}
    {dialog?.kind === 'history' && <HistoryDialog onClose={() => setDialog(null)} onOpen={(request, name) => { show(newTab(request, name)); setDialog(null); }} />}
    {dialog?.kind === 'code' && <CodeDialog request={active.draft} auth={inherited} lookup={openLookup} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'save' && <SaveDialog name={active.name || active.draft.url.replace(/^\{\{[^}]+\}\}|^https?:\/\//, '')} collections={list.state.status === 'ready' ? list.state.data : []} load={async id => collections[id] ?? load(id)} onSave={saveAs} onClose={() => setDialog(null)} />}
    {dialog?.kind === 'conflict' && <Modal title={t('Someone else changed this request', 'Người khác vừa sửa request này')} onClose={() => setDialog(null)}><p>{t('Your version is still here. What should happen?', 'Bản của bạn vẫn còn đây. Bạn muốn làm gì?')}</p><div className="n52-actions">
      <button type="button" className="n52-btn n52-btn-primary" onClick={() => { update(active.key, { item: null, collection: null, saved: null }); setDialog({ kind: 'save' }); }}>{t('Save mine as a new request', 'Lưu bản của tôi thành request mới')}</button>
      <button type="button" className="n52-btn" onClick={() => void guarded(async () => { const fresh = (await load(active.collection!)).items.find(entry => entry.id === active.item); if (fresh?.kind === 'request') update(active.key, { name: fresh.name, draft: fresh.definition, revision: fresh.revision, saved: same(fresh.definition) }); setDialog(null); })}>{t('Take the other version', 'Lấy bản của người kia')}</button></div></Modal>}
    {inDialog && dialog?.kind === 'run' && <RunnerDialog collection={inDialog} start={dialog.item?.id ?? null} newSession={() => sessionFor(inDialog)} tools={signal => clientTools(environment?.id ?? null, false, signal)} onClose={() => setDialog(null)} />}
    {inDialog && dialog?.kind === 'settings' && <SettingsDialog collection={inDialog} folder={dialog.item} onKeep={keepSecret} onSaved={() => refresh(inDialog.id)} onClose={() => setDialog(null)} />}
    {inDialog && dialog?.kind === 'security' && <SecurityDialog collection={inDialog} onClose={() => setDialog(null)} />}
    {inDialog && dialog?.kind === 'rename' && <NameDialog title={t('Rename', 'Đổi tên')} value={dialog.item!.name} onClose={() => setDialog(null)} onSave={async name => { const saved = await changeItem(dialog.item!.id, { name, definition: dialog.item!.definition, revision: dialog.item!.revision }); setTabs(all => all.map(tab => tab.item === saved.id ? { ...tab, name, revision: saved.revision } : tab)); await load(inDialog.id); }} />}
    {inDialog && dialog?.kind === 'folder' && <NameDialog title={t('New folder', 'Thư mục mới')} onClose={() => setDialog(null)} onSave={async name => { await addItem(inDialog.id, dialog.item?.id ?? null, { kind: 'folder', name, definition: blankShared(), items: [] }); await refresh(inDialog.id); setOpen(all => new Set(all).add(inDialog.id)); }} />}
    {inDialog && dialog?.kind === 'request' && <NameDialog title={t('New request', 'Request mới')} onClose={() => setDialog(null)} onSave={async name => { const added = await addItem(inDialog.id, dialog.item?.id ?? null, { kind: 'request', name, definition: blankRequest() }); const fresh = await load(inDialog.id); await refresh(); setOpen(all => new Set(all).add(inDialog.id)); openItem(fresh.items.find(entry => entry.id === added.id)!); }} />}
  </div>;
}

function SaveDialog({ name, collections, load, onSave, onClose }: { name: string; collections: { id: string; name: string }[]; load: (id: string) => Promise<Collection>; onSave: (collection: string, parent: string | null, name: string) => Promise<void>; onClose: () => void }) {
  const { t } = useLanguage();
  const [target, setTarget] = useState(collections[0]?.id ?? '');
  const [folders, setFolders] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  useEffect(() => {
    let current = true;
    setFolders([]);
    if (target) load(target).then(found => { if (current) setFolders(found.items.filter(entry => entry.kind === 'folder')); }, () => {});
    return () => { current = false; };
  // Loading again on every render would reset the choice.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return <Modal title={t('Save the request', 'Lưu request')} onClose={onClose}><form className="n52-stack" onSubmit={event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    onSave(target, String(form.get('folder') ?? '') || null, String(form.get('name')).trim()).then(onClose, error => { setProblem({ error }); setBusy(false); });
  }}>
    <Field label={t('Name', 'Tên')}><input name="name" autoFocus required maxLength={200} pattern=".*\S.*" defaultValue={name.slice(0, 200)} /></Field>
    <Field label={t('Collection', 'Bộ sưu tập')}><select value={target} onChange={event => setTarget(event.target.value)}>{collections.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}<option value="">{t('A new collection', 'Bộ sưu tập mới')}</option></select></Field>
    {folders.length > 0 && <Field label={t('Folder', 'Thư mục')}><select name="folder"><option value="">{t('None', 'Không')}</option>{folders.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></Field>}
    {problem && <RequestError error={problem.error} />}
    <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={busy}>{t('Save', 'Lưu')}</button><button type="button" className="n52-btn" onClick={onClose}>{t('Cancel', 'Hủy')}</button></div></form></Modal>;
}

function HistoryDialog({ onOpen, onClose }: { onOpen: (request: ApiRequest, name: string) => void; onClose: () => void }) {
  const { lang, t } = useLanguage();
  const { state, setState, reload } = useResource(fetchHistory);
  const [filter, setFilter] = useState<'all' | 'failed'>('all');
  return <Modal wide title={t('What you sent', 'Các request bạn đã gửi')} onClose={onClose}><ResourceView state={state} reload={reload}>{entries => <>
    <Segments label={t('Show', 'Hiện')} value={filter} onChange={setFilter} options={[{ id: 'all', label: t('All', 'Tất cả') }, { id: 'failed', label: t('With errors', 'Có lỗi') }]} />
    {entries.length ? <ul className="n52-history">{entries.filter(entry => filter === 'all' || !entry.status || entry.status >= 400).map(entry => <li key={entry.id}><button type="button" onClick={() => onOpen(entry.request, '')}><b className={`n52-method-${entry.method.toLowerCase()}`}>{entry.method}</b><span>{entry.url}<small>{formatDate(entry.created_at, lang)}{entry.time !== null && ` · ${entry.time} ms`}</small></span>
      <Badge tone={entry.status ? statusTone(entry.status) : 'n52-skipped'}>{entry.status ?? t('no answer', 'không phản hồi')}</Badge></button></li>)}</ul> : <EmptyState>{t('Nothing sent yet.', 'Bạn chưa gửi request nào.')}</EmptyState>}
    <p className="n52-note">{t('Only you see this list. Answers, passwords and tokens are not kept.', 'Chỉ bạn thấy danh sách này. Không lưu phản hồi, mật khẩu hay token.')}</p>
    {entries.length > 0 && <div className="n52-actions"><button type="button" className="n52-btn" onClick={() => { if (confirm(t('Clear your history?', 'Xóa lịch sử của bạn?'))) void clearHistory().then(() => setState({ status: 'ready', data: [] })); }}>{t('Clear history', 'Xóa lịch sử')}</button></div>}</>}</ResourceView></Modal>;
}
