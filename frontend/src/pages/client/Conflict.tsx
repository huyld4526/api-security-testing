// Two people changed one request. Both versions are shown before anything is thrown away.
import { withoutSecrets, type ApiRequest, type Item, type Pair } from '../../../../shared/client/model.ts';
import { useLanguage, type LanguageContextValue } from '../../lib/i18n';
import { formatDate } from '../../lib/resource';
import { Modal, Table } from '../../ui/kit';

export type SavedRequest = Extract<Item, { kind: 'request' }>;

// The database returns object keys in its own order.
const canonical = (value: unknown): string => JSON.stringify(value, (_, item: unknown) =>
  typeof item === 'object' && item !== null && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
const pairs = (list: Pair[], off: string) => list.map(item => `${item.key} = ${item.value}${item.enabled ? '' : ` (${off})`}`).join('\n');

function fields(name: string, request: ApiRequest, t: LanguageContextValue['t']): [string, unknown, string][] {
  const off = t('off', 'tắt');
  const auth = Object.entries(request.auth).filter(([, value]) => value !== '').map(([key, value]) => key === 'type' ? String(value) : `${key}: ${String(value)}`).join('\n');
  const body = request.body.type === 'json' || request.body.type === 'text' ? request.body.text
    : request.body.type === 'graphql' ? `${request.body.query}\n${request.body.variables}`
      : request.body.type === 'none' ? '' : pairs(request.body.fields, off);
  const rows = (list: object[]) => list.map(item => Object.values(item).join(' ')).join('\n');
  return [
    [t('Name', 'Tên'), name, name], [t('Method', 'Phương thức'), request.method, request.method], [t('Address', 'Địa chỉ'), request.url, request.url],
    [t('Parameters', 'Tham số'), request.params, pairs(request.params, off)], ['Header', request.headers, pairs(request.headers, off)],
    [t('Authorization', 'Xác thực'), request.auth, auth], [t('Body', 'Nội dung gửi'), request.body, `${request.body.type}\n${body}`],
    [t('Checks', 'Kiểm tra'), request.checks, rows(request.checks)], [t('Kept values', 'Giá trị lưu lại'), request.captures, rows(request.captures)],
    [t('Script before', 'Script trước khi gửi'), request.before, request.before], [t('Script after', 'Script sau phản hồi'), request.after, request.after],
    [t('Notes', 'Ghi chú'), request.docs, request.docs], [t('Follow redirects', 'Tự chuyển hướng'), request.redirects, request.redirects ? t('yes', 'có') : t('no', 'không')],
  ];
}

export function ConflictDialog({ name, draft, theirs, onKeepBoth, onOverwrite, onTake, onClose }: {
  name: string; draft: ApiRequest; theirs: SavedRequest; onKeepBoth: () => void; onOverwrite: () => void; onTake: () => void; onClose: () => void
}) {
  const { lang, t } = useLanguage();
  const other = fields(theirs.name, theirs.definition, t);
  const differences = fields(name, withoutSecrets(draft).request, t).flatMap(([label, value, text], index) =>
    canonical(value) === canonical(other[index][1]) ? [] : [{ label, mine: text, theirs: other[index][2] }]);
  const show = (text: string) => text.trim() ? <pre className="n52-diff">{text.length > 2000 ? `${text.slice(0, 2000)}…` : text}</pre> : <span className="n52-note">{t('empty', 'trống')}</span>;
  return <Modal wide title={t('Someone else changed this request', 'Người khác đã sửa request này')} onClose={onClose}>
    <p>{theirs.changed_by ? <strong>{theirs.changed_by}</strong> : t('Someone', 'Một người khác')} {t('saved a newer version', 'đã lưu bản mới hơn')}{theirs.changed_at && ` · ${formatDate(theirs.changed_at, lang)}`}. {t('Nothing of yours has been replaced.', 'Bản của bạn chưa bị thay thế.')}</p>
    {differences.length ? <Table head={[t('Field', 'Mục khác nhau'), t('Yours (not saved)', 'Bản của bạn (chưa lưu)'), t('Saved on the server', 'Bản trên máy chủ')]}>
      {differences.map(row => <tr key={row.label}><td><strong>{row.label}</strong></td><td data-label={t('Yours', 'Bản của bạn')}>{show(row.mine)}</td><td data-label={t('Server', 'Máy chủ')}>{show(row.theirs)}</td></tr>)}
    </Table> : <p className="n52-note">{t('Both versions look the same.', 'Hai bản giống nhau.')}</p>}
    <div className="n52-actions">
      <button type="button" className="n52-btn n52-btn-primary" onClick={onKeepBoth}>{t('Keep both: save mine as a new request', 'Giữ cả hai: lưu bản của tôi thành request mới')}</button>
      <button type="button" className="n52-btn" onClick={onOverwrite}>{t('Replace the server version with mine', 'Ghi đè bằng bản của tôi')}</button>
      <button type="button" className="n52-btn" onClick={onTake}>{t('Use the server version', 'Dùng bản trên máy chủ')}</button>
    </div>
    <p className="n52-note">{t('If you use the server version, yours stays under "Restore closed draft".', 'Nếu dùng bản trên máy chủ, bản của bạn vẫn nằm ở "Khôi phục nháp".')}</p>
  </Modal>;
}
