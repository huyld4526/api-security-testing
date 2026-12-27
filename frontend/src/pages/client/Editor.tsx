import { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Code2, FileText, Layers, ListChecks, Lock, Send, Square, StickyNote } from 'lucide-react';
import { splitUrl } from '../../../../shared/client/convert.ts';
import { checkOperators, httpMethods, type ApiRequest, type Capture, type Check, type OAuth, type RequestAuth, type RequestBody } from '../../../../shared/client/model.ts';
import { fill } from '../../../../shared/client/wire.ts';
import { useLanguage, type LanguageContextValue } from '../../lib/i18n';
import { Field } from '../../ui/kit';
import { AddButton, AuthEditor, CodeArea, PairTable, Switch, type KeepSecret } from './parts';

const headerNames = ['Accept', 'Accept-Language', 'Authorization', 'Cache-Control', 'Content-Type', 'Cookie', 'If-None-Match', 'Origin', 'Referer', 'User-Agent', 'X-API-Key', 'X-Request-ID'];
type Section = 'params' | 'auth' | 'headers' | 'body' | 'checks' | 'scripts' | 'docs';
type T = LanguageContextValue['t'];

export function RequestEditor({ request, inherited, inCollection, busy, lookup, isSecret, onChange, onSend, onStop, onKeep, onSignIn }: {
  request: ApiRequest; inherited: RequestAuth; inCollection: boolean; busy: boolean; lookup: (name: string) => string | undefined; isSecret: (name: string) => boolean
  onChange: (request: ApiRequest) => void; onSend: () => void; onStop: () => void; onKeep: KeepSecret; onSignIn: (auth: OAuth) => Promise<void>
}) {
  const { t } = useLanguage();
  const [section, setSection] = useState<Section>('params');
  const panel = useRef<HTMLDivElement>(null);
  const set = (change: Partial<ApiRequest>) => onChange({ ...request, ...change });
  const { address, missing } = useMemo(() => {
    const unknown = new Set<string>();
    const text = fill(request.url, name => isSecret(name) ? '••••••' : lookup(name), unknown);
    const query = request.params.filter(item => item.enabled && item.key).map(item => `${item.key}=${fill(item.value, name => isSecret(name) ? '••••••' : lookup(name), unknown)}`).join('&');
    return { address: text + (query && `?${query}`), missing: [...unknown] };
  }, [request.url, request.params, lookup, isSecret]);
  // An address pasted with "?a=1" fills the parameter table.
  function changeUrl(value: string) {
    const read = value.includes('?') && !request.url.includes('?') ? splitUrl(value) : null;
    set(read && read.params.length ? { url: read.url, params: [...request.params, ...read.params] } : { url: value });
  }
  const used = (rows: { enabled: boolean; key: string }[]) => rows.filter(item => item.enabled && item.key).length;
  const scripts = Number(Boolean(request.before.trim())) + Number(Boolean(request.after.trim()));
  const params = used(request.params);
  const titles: Record<Section, string> = { params: t('Parameters', 'Tham số'), auth: t('Authorization', 'Xác thực'), headers: 'Header',
    body: t('Body', 'Nội dung gửi'), checks: t('Checks', 'Kiểm tra'), scripts: 'Script', docs: t('Notes', 'Ghi chú') };
  const auth = request.auth.type === 'inherit' ? inherited.type : request.auth.type;
  const side = [
    { id: 'auth' as const, icon: Lock, state: auth === 'none' || auth === 'inherit' ? t('None', 'Không dùng') : { bearer: 'Bearer', basic: 'Basic', apikey: 'API key', oauth2: 'OAuth 2.0' }[auth] },
    { id: 'headers' as const, icon: Layers, state: String(used(request.headers)) },
    { id: 'body' as const, icon: FileText, state: request.body.type === 'none' ? t('Empty', 'Trống') : { json: 'JSON', text: t('Text', 'Văn bản'), form: 'Form', multipart: 'Multipart', graphql: 'GraphQL' }[request.body.type] },
  ];
  const more = [
    { id: 'checks' as const, icon: ListChecks, count: request.checks.length + request.captures.length },
    { id: 'scripts' as const, icon: Code2, count: scripts },
    { id: 'docs' as const, icon: StickyNote, count: request.docs ? 1 : 0 },
  ];
  return <div className="n52-stack">
    <form className="n52-send" onSubmit={event => { event.preventDefault(); if (busy) onStop(); else onSend(); }}>
      <div className="n52-url">
        <select className={`n52-method n52-method-${request.method.toLowerCase()}`} aria-label={t('Method', 'Phương thức')} value={request.method} onChange={event => set({ method: event.target.value as ApiRequest['method'] })}>
          {httpMethods.map(method => <option key={method} value={method} className={`n52-method-${method.toLowerCase()}`}>{method}</option>)}
        </select>
        <input aria-label={t('Address', 'Địa chỉ')} value={request.url} placeholder={t('Enter an address, e.g. http://127.0.0.1:8001/health', 'Nhập địa chỉ, ví dụ http://127.0.0.1:8001/health')} spellCheck={false} autoComplete="off" autoCapitalize="off" onChange={event => changeUrl(event.target.value)} />
      </div>
      <button className="n52-btn n52-btn-primary">{busy ? <><Square size={18} aria-hidden />{t('Stop', 'Dừng')}</> : <><Send size={18} aria-hidden />{t('Send', 'Gửi')}</>}</button>
      <small className="n52-shortcut">Ctrl + Enter</small>
    </form>
    {request.url && address !== request.url && <p className="n52-note n52-address">→ {address}</p>}
    {missing.length > 0 && <p className="n52-notice" role="status">{t('These variables have no value yet', 'Các biến này chưa có giá trị')}: {missing.map(name => `{{${name}}}`).join(', ')}</p>}
    <div className="n52-block-head n52-setup-head">
      <h2>{t('Request setup', 'Cấu hình request')}</h2>
      <span className="n52-note">{params ? t(`${params} parameter(s)`, `${params} tham số`) : t('No parameters', 'Không có tham số')}</span>
      <div className="n52-more" role="group" aria-label={t('Additional request settings', 'Cấu hình bổ sung')}>
        {more.map(({ id, icon: Icon, count }) => <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}>
          <Icon size={18} aria-hidden />{titles[id]}{count > 0 && <span className="n52-dot-count">{count}</span>}</button>)}
      </div>
    </div>
    <div className="n52-setup">
      <div className="n52-stack">
        <div className="n52-block-title">
          <h3>{titles[section]}</h3>
          {section === 'params'
            ? <AddButton onClick={() => panel.current!.querySelector<HTMLInputElement>('.n52-pair:last-of-type input:not([type="checkbox"])')!.focus()}>{t('Add', 'Thêm')}</AddButton>
            : <button type="button" className="n52-btn" onClick={() => setSection('params')}><ArrowLeft size={18} aria-hidden />{titles.params}</button>}
        </div>
        <div ref={panel} role="region" aria-label={titles[section]} className="n52-panel">
      {section === 'params' && <PairTable label={t('Parameters', 'Tham số')} rows={request.params} onChange={params => set({ params })} hint={t('Added to the address after "?". Use {{name}} for a variable.', 'Được thêm vào địa chỉ sau dấu "?". Dùng {{tên}} để chèn biến.')} />}
      {section === 'auth' && <AuthEditor auth={request.auth} inheritable={inCollection || request.auth.type === 'inherit'} inherited={inherited} onChange={auth => set({ auth })} onKeep={onKeep} onSignIn={onSignIn} />}
      {section === 'headers' && <PairTable label="Header" rows={request.headers} names={headerNames} onChange={headers => set({ headers })} hint={t('Content-Type and authorization are added by themselves.', 'Content-Type và thông tin xác thực được tự thêm.')} />}
      {section === 'body' && <BodyEditor body={request.body} onChange={body => set({ body, ...body.type !== 'none' && request.method === 'GET' && request.body.type === 'none' && { method: 'POST' as const } })} />}
      {section === 'checks' && <ChecksEditor request={request} onChange={set} />}
      {section === 'scripts' && <ScriptsEditor before={request.before} after={request.after} onChange={set} />}
      {section === 'docs' && <div className="n52-stack"><textarea className="n52-code-area n52-plain-area" rows={8} aria-label={t('Notes', 'Ghi chú')} value={request.docs} placeholder={t('What is this request for? What should the reader know?', 'Request này dùng để làm gì? Người khác cần biết điều gì?')} onChange={event => set({ docs: event.target.value })} />
        <Switch checked={request.redirects} onChange={redirects => set({ redirects })}>{t('Follow redirects', 'Tự đi theo chuyển hướng')}</Switch></div>}
        </div>
      </div>
      <div className="n52-setup-side">{side.map(({ id, icon: Icon, state }) => <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}>
        <Icon size={20} aria-hidden /><span><strong>{titles[id]}</strong> ({state})</span><ChevronRight size={20} aria-hidden /></button>)}</div>
    </div>
  </div>;
}

function BodyEditor({ body, onChange }: { body: RequestBody; onChange: (body: RequestBody) => void }) {
  const { t } = useLanguage();
  const [note, setNote] = useState('');
  const text = body.type === 'json' || body.type === 'text' ? body.text : '';
  const fields = body.type === 'form' || body.type === 'multipart' ? body.fields : [];
  const blank: Record<RequestBody['type'], () => RequestBody> = { none: () => ({ type: 'none' }), json: () => ({ type: 'json', text }), text: () => ({ type: 'text', text, media: 'text/plain' }),
    form: () => ({ type: 'form', fields: fields.map(({ key, value, enabled }) => ({ key, value, enabled })) }), multipart: () => ({ type: 'multipart', fields }), graphql: () => ({ type: 'graphql', query: '', variables: '' }) };
  function format() {
    // Variables may stand where a number would, so they are put aside while formatting.
    const names: string[] = [];
    const safe = text.replace(/("(?:[^"\\]|\\.)*")|(\{\{[^{}]+\}\})/g, (whole, quoted?: string) => quoted ?? `"\u0000${names.push(whole) - 1}\u0000"`);
    try { onChange({ type: 'json', text: JSON.stringify(JSON.parse(safe), null, 2).replace(/"\\u0000(\d+)\\u0000"/g, (_, index: string) => names[Number(index)]) }); setNote(''); }
    catch (error) { setNote(`${t('This is not valid JSON', 'Chưa đúng cú pháp JSON')}: ${error instanceof Error ? error.message : ''}`); }
  }
  const pick = async (file: File) => new Promise<string>((done, fail) => { const reader = new FileReader(); reader.onload = () => done(String(reader.result).split(',')[1] ?? ''); reader.onerror = () => fail(reader.error); reader.readAsDataURL(file); });
  return <div className="n52-stack">
    <div className="n52-actions"><select className="n52-inline" aria-label={t('Kind of body', 'Kiểu nội dung')} value={body.type} onChange={event => { setNote(''); onChange(blank[event.target.value as RequestBody['type']]()); }}>
      <option value="none">{t('Nothing', 'Không gửi nội dung')}</option><option value="json">JSON</option><option value="form">{t('Form (urlencoded)', 'Biểu mẫu (urlencoded)')}</option><option value="multipart">{t('Form with files', 'Biểu mẫu có tệp')}</option><option value="graphql">GraphQL</option><option value="text">{t('Text, XML, other', 'Văn bản, XML, khác')}</option></select>
      {body.type === 'json' && <button type="button" className="n52-btn" onClick={format}>{t('Tidy up', 'Định dạng')}</button>}
      {body.type === 'text' && <input className="n52-inline-input" aria-label="Content-Type" list="n52-media" value={body.media} onChange={event => onChange({ ...body, media: event.target.value })} />}
      <datalist id="n52-media"><option value="text/plain" /><option value="application/xml" /><option value="text/html" /><option value="text/csv" /></datalist></div>
    {(body.type === 'json' || body.type === 'text') && <CodeArea label={t('Body', 'Nội dung gửi')} value={body.text} onChange={value => { setNote(''); onChange({ ...body, text: value }); }} placeholder={body.type === 'json' ? '{\n  "name": "{{name}}"\n}' : ''} />}
    {note && <p className="n52-notice n52-notice-error" role="alert">{note}</p>}
    {body.type === 'form' && <PairTable label={t('Form', 'Biểu mẫu')} rows={body.fields} onChange={next => onChange({ ...body, fields: next })} />}
    {body.type === 'multipart' && <PairTable label={t('Form with files', 'Biểu mẫu có tệp')} rows={body.fields} onChange={next => onChange({ ...body, fields: next })} hint={t('Up to about 14 MB. Files are sent but not saved with the request.', 'Tối đa khoảng 14 MB. Tệp được gửi đi nhưng không lưu cùng request.')}
      extra={(row, change) => <span className="n52-file-cell">{row.file ? <span className="n52-file">{row.file.name}{row.file.data === undefined && <em> · {t('choose again', 'cần chọn lại')}</em>}</span> : <input value={row.value} placeholder={t('Value', 'Giá trị')} aria-label={t('Value', 'Giá trị')} onChange={event => change({ ...row, value: event.target.value })} />}
        <label className="n52-btn n52-file-btn">{t('File', 'Tệp')}<input type="file" className="n52-sr" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void pick(file).then(data => change({ ...row, key: row.key || 'file', value: '', file: { name: file.name, type: file.type, data } })); }} /></label></span>} />}
    {body.type === 'graphql' && <><Field label={t('Query', 'Truy vấn')}><CodeArea label={t('Query', 'Truy vấn')} rows={8} value={body.query} onChange={query => onChange({ ...body, query })} placeholder={'query {\n  me { id }\n}'} /></Field>
      <Field label={t('Variables (JSON)', 'Biến (JSON)')}><CodeArea label={t('Variables', 'Biến')} rows={4} value={body.variables} onChange={variables => onChange({ ...body, variables })} /></Field></>}
  </div>;
}

export const operatorNames = (t: T): Record<Check['op'], string> => ({ equals: t('equals', 'bằng'), not_equals: t('is not', 'khác'), less: t('is less than', 'nhỏ hơn'), greater: t('is more than', 'lớn hơn'), contains: t('contains', 'có chứa'), matches: t('matches the pattern', 'khớp mẫu (regex)'), exists: t('exists', 'có mặt'), missing: t('is missing', 'không có mặt') });
function ChecksEditor({ request, onChange }: { request: ApiRequest; onChange: (change: Partial<ApiRequest>) => void }) {
  const { t } = useLanguage();
  const names = operatorNames(t);
  const { checks, captures } = request;
  const sources: Record<Check['source'], string> = { status: t('Status code', 'Mã trạng thái'), time: t('Time (ms)', 'Thời gian (ms)'), body: t('Value in the JSON answer', 'Giá trị trong JSON trả về'), header: 'Header', text: t('Whole answer', 'Toàn bộ phản hồi') };
  const set = (index: number, change: Partial<Check>) => onChange({ checks: checks.map((item, at) => at === index ? { ...item, ...change } : item) });
  const setCapture = (index: number, change: Partial<Capture>) => onChange({ captures: captures.map((item, at) => at === index ? { ...item, ...change } : item) });
  const add = (check: Partial<Check>) => onChange({ checks: [...checks, { source: 'status', path: '', op: 'equals', value: '', enabled: true, ...check }] });
  const remove = (list: 'checks' | 'captures', index: number) => <button type="button" className="n52-btn" onClick={() => onChange({ [list]: request[list].filter((_, at) => at !== index) })}>{t('Remove', 'Xóa')}</button>;
  return <div className="n52-stack">
    <p>{t('Checks run after every answer. No code needed.', 'Các điều kiện này được kiểm tra sau mỗi phản hồi, không cần viết code.')}</p>
    {checks.map((check, index) => <div key={index} className={`n52-rule${check.enabled ? '' : ' n52-off'}`}>
      <input type="checkbox" checked={check.enabled} aria-label={t('Use this check', 'Dùng điều kiện này')} onChange={event => set(index, { enabled: event.target.checked })} />
      <select aria-label={t('What to look at', 'Xem xét')} value={check.source} onChange={event => set(index, { source: event.target.value as Check['source'] })}>{Object.entries(sources).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
      {(check.source === 'body' || check.source === 'header') && <input aria-label={t('Where', 'Vị trí')} value={check.path} placeholder={check.source === 'body' ? 'data.items[0].id' : 'content-type'} spellCheck={false} onChange={event => set(index, { path: event.target.value })} />}
      <select aria-label={t('Condition', 'Điều kiện')} value={check.op} onChange={event => set(index, { op: event.target.value as Check['op'] })}>{checkOperators.map(op => <option key={op} value={op}>{names[op]}</option>)}</select>
      {check.op !== 'exists' && check.op !== 'missing' && <input aria-label={t('Expected value', 'Giá trị mong đợi')} value={check.value} placeholder={check.source === 'status' ? '200' : ''} spellCheck={false} onChange={event => set(index, { value: event.target.value })} />}
      {remove('checks', index)}
    </div>)}
    <div className="n52-actions"><button type="button" className="n52-btn" onClick={() => add({ value: '200' })}>+ {t('Status is 200', 'Mã trạng thái là 200')}</button>
      <button type="button" className="n52-btn" onClick={() => add({ source: 'time', op: 'less', value: '1000' })}>+ {t('Faster than 1 second', 'Nhanh hơn 1 giây')}</button>
      <button type="button" className="n52-btn" onClick={() => add({ source: 'body', op: 'exists' })}>+ {t('A value in the answer', 'Một giá trị trong phản hồi')}</button></div>
    <h3>{t('Keep values for the next requests', 'Lưu giá trị cho request sau')}</h3>
    {captures.map((item, index) => <div key={index} className={`n52-rule${item.enabled ? '' : ' n52-off'}`}>
      <input type="checkbox" checked={item.enabled} aria-label={t('Use this row', 'Dùng dòng này')} onChange={event => setCapture(index, { enabled: event.target.checked })} />
      <select aria-label={t('Take from', 'Lấy từ')} value={item.source} onChange={event => setCapture(index, { source: event.target.value as Capture['source'] })}><option value="body">JSON</option><option value="header">Header</option></select>
      <input aria-label={t('Where', 'Vị trí')} value={item.path} placeholder={item.source === 'body' ? 'data.token' : 'location'} spellCheck={false} onChange={event => setCapture(index, { path: event.target.value })} />
      <span aria-hidden>→</span>
      <input aria-label={t('Name of the variable', 'Tên biến')} value={item.name} placeholder={t('variable name', 'tên biến')} spellCheck={false} onChange={event => setCapture(index, { name: event.target.value })} />
      {remove('captures', index)}
    </div>)}
    <div className="n52-actions"><button type="button" className="n52-btn" onClick={() => onChange({ captures: [...captures, { source: 'body', path: '', name: '', enabled: true }] })}>+ {t('Keep a value', 'Lưu một giá trị')}</button></div>
    <p className="n52-note">{t('Example: keep data.token as token, then use {{token}} in the next request. Kept values stay in this browser tab only.', 'Ví dụ: lưu data.token thành token, rồi dùng {{token}} ở request sau. Giá trị này chỉ nằm trong tab trình duyệt đang mở.')}</p>
  </div>;
}

export function ScriptsEditor({ before, after, onChange }: { before: string; after: string; onChange: (change: { before?: string; after?: string }) => void }) {
  const { t } = useLanguage();
  return <div className="n52-stack">
    <p>{t('For people who write code. Scripts made for Postman (pm.test, pm.expect, pm.environment…) work here.', 'Dành cho người viết code. Script của Postman (pm.test, pm.expect, pm.environment…) dùng được ở đây.')}</p>
    <Field label={t('Before sending', 'Trước khi gửi')}><CodeArea label={t('Before sending', 'Trước khi gửi')} rows={6} value={before} onChange={value => onChange({ before: value })} placeholder={"pm.variables.set('now', Date.now());"} /></Field>
    <Field label={t('After the answer', 'Sau khi nhận phản hồi')}><CodeArea label={t('After the answer', 'Sau khi nhận phản hồi')} rows={8} value={after} onChange={value => onChange({ after: value })} placeholder={"pm.test('200', () => pm.response.to.have.status(200));"} /></Field>
    <p className="n52-note">{t('Scripts run in isolation: they cannot reach the Portal or your files. Libraries such as lodash and CryptoJS are not available.', 'Script chạy cách ly, không truy cập được Portal hay tệp trên máy. Chưa có thư viện như lodash, CryptoJS.')}</p>
  </div>;
}
