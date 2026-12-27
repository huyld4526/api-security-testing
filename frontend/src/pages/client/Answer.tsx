import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, Copy, Download, XCircle } from 'lucide-react';
import { headerOf, jsonOf } from '../../../../shared/client/checks.ts';
import type { ApiResponse } from '../../../../shared/client/model.ts';
import type { Result } from '../../../../shared/client/run.ts';
import { decodeBase64 } from '../../../../shared/client/wire.ts';
import { useLanguage } from '../../lib/i18n';
import { serverText } from '../../lib/messages';
import { Badge, Table } from '../../ui/kit';
import { download, Segments } from './parts';

export const sizeText = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(1)} MB`;
export const statusTone = (status: number) => status < 300 ? 'n52-pass' : status < 400 ? 'n52-low' : status < 500 ? 'n52-high' : 'n52-fail';
type View = 'body' | 'values' | 'headers' | 'checks' | 'sent';

export function Answer({ result, onCheck, onCapture }: { result: Result; onCheck: (path: string, value: string) => void; onCapture: (path: string) => string }) {
  const { lang, t } = useLanguage();
  const [view, setView] = useState<View>('body');
  const { response, tests, logs } = result;
  const failed = tests.filter(item => !item.passed).length;
  const place = useRef<HTMLElement>(null);
  // A new answer below the fold would go unnoticed.
  useEffect(() => { if (place.current!.getBoundingClientRect().top > window.innerHeight * .7) place.current!.scrollIntoView({ block: 'center' }); }, []);
  if (!response) return <section ref={place} className="n52-answer n52-stack" aria-live="polite">
    <div className="n52-notice n52-notice-error" role="alert"><span><strong>{t('No answer', 'Chưa nhận được phản hồi')}</strong><small>{serverText(result.problem ?? '', lang)}</small></span></div>
    <Checks tests={tests} logs={logs} /></section>;
  const json = !response.binary && /json/i.test(headerOf(response, 'content-type') ?? '') || /^\s*[[{]/.test(response.binary ? '' : response.body.slice(0, 100));
  const shown = view === 'values' && !json ? 'body' : view;
  return <section ref={place} className="n52-answer n52-stack" aria-label={t('Answer', 'Phản hồi')} aria-live="polite">
    <div className="n52-actions n52-answer-head"><Badge tone={`n52-status ${statusTone(response.status)}`}>{response.status} {response.reason}</Badge>
      <span>{response.time} ms</span><span>{sizeText(response.size)}</span>{response.redirects > 0 && <span>{t(`${response.redirects} redirect(s)`, `${response.redirects} lần chuyển hướng`)}</span>}
      {tests.length > 0 && <button type="button" className="n52-text-btn" onClick={() => setView('checks')}>{failed ? <XCircle size={18} className="n52-icon-fail" aria-hidden /> : <CheckCircle2 size={18} className="n52-icon-pass" aria-hidden />} {t(`${tests.length - failed}/${tests.length} checks passed`, `Đạt ${tests.length - failed}/${tests.length} điều kiện`)}</button>}</div>
    <Segments<View> label={t('Parts of the answer', 'Các phần của phản hồi')} value={shown} onChange={setView} options={[{ id: 'body', label: t('Content', 'Nội dung') }, ...json ? [{ id: 'values' as const, label: t('Pick values', 'Chọn giá trị') }] : [],
      { id: 'headers', label: 'Header', count: response.headers.length }, { id: 'checks', label: t('Checks', 'Kiểm tra'), count: tests.length }, { id: 'sent', label: t('What was sent', 'Đã gửi gì') }]} />
    {shown === 'body' && <Content response={response} json={json} />}
    {shown === 'values' && <Values response={response} onCheck={onCheck} onCapture={onCapture} />}
    {shown === 'headers' && <Headers list={response.headers} />}
    {shown === 'checks' && <Checks tests={tests} logs={logs} />}
    {shown === 'sent' && <div className="n52-stack"><p className="n52-address"><strong>{response.sent.method}</strong> <code>{response.sent.url}</code></p><Headers list={response.sent.headers} />
      {response.sent.body && <pre className="n52-body">{response.sent.body}</pre>}<p className="n52-note">{t('Secret values are hidden here.', 'Giá trị bí mật đã được che.')}</p></div>}
  </section>;
}

const tokens = /("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
const maxColoured = 200_000;
function coloured(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let done = 0;
  for (const match of text.matchAll(tokens)) {
    parts.push(text.slice(done, match.index));
    parts.push(<span key={match.index} className={match[2] ? 'n52-j-key' : match[1] ? 'n52-j-text' : match[3] ? 'n52-j-word' : 'n52-j-number'}>{match[1] ?? match[0]}</span>, match[2] ?? '');
    done = match.index + match[0].length;
  }
  return [...parts, text.slice(done)];
}
function found(text: string, search: string) {
  const parts: ReactNode[] = [];
  const lower = text.toLowerCase();
  const wanted = search.toLowerCase();
  let done = 0;
  let count = 0;
  for (let at = lower.indexOf(wanted); at >= 0; at = lower.indexOf(wanted, at + wanted.length)) {
    if (++count <= 1000) { parts.push(text.slice(done, at), <mark key={at}>{text.slice(at, at + wanted.length)}</mark>); done = at + wanted.length; }
  }
  return { parts: [...parts, text.slice(done)], count };
}

function Content({ response, json }: { response: ApiResponse; json: boolean }) {
  const { t } = useLanguage();
  const [raw, setRaw] = useState(false);
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);
  const type = headerOf(response, 'content-type') ?? '';
  const pretty = useMemo(() => {
    if (!json || response.truncated) return null;
    try { return JSON.stringify(JSON.parse(response.body), null, 2); } catch { return null; }
  }, [response, json]);
  // Numbers beyond JavaScript's precision would change while formatting, so those answers say so.
  const rounded = pretty !== null && /(?<![\d."])\d{17,}(?![\d"])/.test(response.body);
  const text = raw || pretty === null ? response.body : pretty;
  const matches = useMemo(() => search && !response.binary ? found(text, search) : null, [text, search, response.binary]);
  const save = () => download(`response.${/json/.test(type) ? 'json' : /html/.test(type) ? 'html' : /png|jpe?g|gif|webp|pdf|zip|csv|xml/.exec(type)?.[0] ?? 'txt'}`, response.binary ? decodeBase64(response.body) : response.body, type || 'text/plain');
  return <div className="n52-stack">
    <div className="n52-actions">
      {!response.binary && <input className="n52-search n52-inline-input" type="search" value={search} placeholder={t('Find in the answer', 'Tìm trong phản hồi')} aria-label={t('Find in the answer', 'Tìm trong phản hồi')} onChange={event => setSearch(event.target.value)} />}
      {matches && <span role="status">{t(`${matches.count} found`, `Tìm thấy ${matches.count}`)}</span>}
      {pretty !== null && <button type="button" className="n52-btn" aria-pressed={raw} onClick={() => setRaw(!raw)}>{raw ? t('Tidy', 'Dễ đọc') : t('As received', 'Nguyên bản')}</button>}
      {!response.binary && <button type="button" className="n52-btn" onClick={() => void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}><Copy size={18} aria-hidden />{copied ? t('Copied', 'Đã chép') : t('Copy', 'Chép')}</button>}
      <button type="button" className="n52-btn" onClick={save}><Download size={18} aria-hidden />{t('Download', 'Tải về')}</button>
    </div>
    {response.truncated && <p className="n52-notice">{t('The answer is longer than 5 MB. Only the first part is shown.', 'Phản hồi dài hơn 5 MB, chỉ hiện phần đầu.')}</p>}
    {rounded && !raw && <p className="n52-notice">{t('Very large numbers are rounded in this view. "As received" shows them exactly.', 'Số rất lớn bị làm tròn ở chế độ này. Xem "Nguyên bản" để có giá trị chính xác.')}</p>}
    {response.binary ? /^image\/(?:png|jpeg|gif|webp)/.test(type) ? <img className="n52-picture" src={`data:${type.split(';')[0]};base64,${response.body}`} alt={t('Picture from the API', 'Hình từ API')} /> : <p className="n52-empty">{t('This is a file. Download it to look at it.', 'Đây là một tệp. Hãy tải về để xem.')}</p>
      : response.body ? <pre className="n52-body" tabIndex={0}>{matches ? matches.parts : text === pretty && text.length <= maxColoured ? coloured(text) : text}</pre> : <p className="n52-empty">{t('The answer has no content.', 'Phản hồi không có nội dung.')}</p>}
  </div>;
}

function Values({ response, onCheck, onCapture }: { response: ApiResponse; onCheck: (path: string, value: string) => void; onCapture: (path: string) => string }) {
  const { t } = useLanguage();
  const [added, setAdded] = useState('');
  const rows = useMemo(() => {
    const list: { path: string; value: string }[] = [];
    const visit = (value: unknown, path: string) => {
      if (list.length >= 300) return;
      if (typeof value === 'object' && value !== null) for (const [key, item] of Object.entries(value)) visit(item, Array.isArray(value) ? `${path}[${key}]` : /^[\w-]+$/.test(key) ? `${path}${path && '.'}${key}` : `${path}["${key.replaceAll('"', '')}"]`);
      else list.push({ path, value: typeof value === 'string' ? value : JSON.stringify(value) });
    };
    visit(jsonOf(response), '');
    return list;
  }, [response]);
  return <div className="n52-stack"><p>{t('Click to check a value every time, or to use it in the next request.', 'Bấm để luôn kiểm tra giá trị này, hoặc dùng nó cho request sau.')}</p>
    <p className="n52-note" role="status">{added}</p>
    <Table head={[t('Where', 'Vị trí'), t('Value', 'Giá trị'), '']}>{rows.map(row => <tr key={row.path}><td><code>{row.path}</code></td><td data-label={t('Value', 'Giá trị')}>{row.value.slice(0, 120) || '""'}</td>
      <td><div className="n52-actions"><button type="button" className="n52-btn" onClick={() => { onCheck(row.path, row.value); setAdded(t(`Added a check: ${row.path}`, `Đã thêm điều kiện: ${row.path}`)); }}>{t('Check', 'Kiểm tra')}</button>
        <button type="button" className="n52-btn" onClick={() => { const name = onCapture(row.path); setAdded(t(`Kept. Use {{${name}}} in other requests.`, `Đã lưu. Dùng {{${name}}} ở các request khác.`)); }}>{t('Keep as variable', 'Lưu thành biến')}</button></div></td></tr>)}</Table>
    {rows.length === 300 && <p className="n52-note">{t('The first 300 values are listed.', 'Chỉ liệt kê 300 giá trị đầu.')}</p>}</div>;
}
const Headers = ({ list }: { list: [string, string][] }) => <dl className="n52-facts n52-headers">{list.map(([key, value], index) => <div key={index}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>;
export function Checks({ tests, logs }: Pick<Result, 'tests' | 'logs'>) {
  const { t } = useLanguage();
  if (!tests.length && !logs.length) return <p className="n52-empty">{t('No checks yet. Add some under "Checks" in the request.', 'Chưa có điều kiện nào. Thêm ở mục "Kiểm tra" của request.')}</p>;
  return <div className="n52-stack">{tests.length > 0 && <ul className="n52-verdicts">{tests.map((item, index) => <li key={index}>{item.passed ? <CheckCircle2 size={20} className="n52-icon-pass" aria-label={t('Passed', 'Đạt')} /> : <XCircle size={20} className="n52-icon-fail" aria-label={t('Failed', 'Không đạt')} />}
    <span>{item.name}{item.detail && <small>{item.name === 'Pre-request script' || item.name === 'Test script' ? '' : `${t('got', 'nhận được')}: `}{item.detail}</small>}</span></li>)}</ul>}
    {logs.length > 0 && <div><strong>Console</strong><pre className="n52-body">{logs.join('\n')}</pre></div>}</div>;
}
