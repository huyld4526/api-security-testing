import { useCallback, useState } from 'react';
import { FileUp } from 'lucide-react';
import type { ReportCheck, ReportInput } from '../../../../shared/report.ts';
import { previewZap, zapLabel, type ZapPreview } from '../../../../shared/zap.ts';
import { fetchSpec, type Spec, type Target } from '../../lib/api';
import { useLanguage } from '../../lib/i18n';
import { useResource } from '../../lib/resource';
import { Field, ResourceView, SeverityBadge, Table } from '../../ui/kit';
import { SpecImport } from './ApiCatalog';

type Props = {
  version: Target['versions'][number];
  saving: boolean;
  onSave: (report: ReportInput) => void;
};

export function ZapImport(props: Props) {
  const { t } = useLanguage();
  const { id, base_url } = props.version;
  const load = useCallback((signal: AbortSignal) => fetchSpec(id, signal), [id]);
  const { state, reload, setState } = useResource(load);
  return <ResourceView state={state} reload={reload}>{spec => <>
    <p className="n52-note">{t('Only routes in the API catalog for', 'Chỉ nhận đường dẫn có trong danh mục API của')} <code>{base_url}</code>. {t('Raw URLs, evidence and messages stay in your browser.', 'URL gốc, bằng chứng và nội dung trao đổi chỉ được đọc tại trình duyệt.')}</p>
    {spec.operations.length ? <Review {...props} spec={spec} /> : <>
      <p>{t('Add the API description first so that IDs are replaced with route templates.', 'Nhập tài liệu API trước để thay các mã định danh bằng đường dẫn mẫu.')}</p>
      <SpecImport versionId={id} onImported={data => setState({ status: 'ready', data })} />
    </>}
  </>}</ResourceView>;
}

type Decision = 'ERROR' | 'FAIL' | 'omit';
function Review({ version, saving, onSave, spec }: Props & { spec: Spec }) {
  const { t } = useLanguage();
  const [preview, setPreview] = useState<ZapPreview | 'format' | 'limit' | 'size' | 'reading'>();
  const [decisions, setDecisions] = useState<Record<number, Decision>>({});
  const [page, setPage] = useState(0);
  const pageSize = 20;
  const confidence = ['', t('Low', 'Thấp'), t('Medium', 'Vừa'), t('High', 'Cao'), t('Confirmed by ZAP', 'ZAP xác nhận')];

  async function read(file: File) {
    setPage(0);
    setDecisions({});
    if (file.size > 8 * 1024 * 1024) { setPreview('size'); return; }
    setPreview('reading');
    let data: unknown;
    try { data = JSON.parse(await file.text()); }
    catch { setPreview('format'); return; }
    setPreview(previewZap(data, version.base_url, spec.operations));
  }

  const report = typeof preview === 'object' ? preview : undefined;
  const alerts = report?.alerts ?? [];
  const checks: ReportCheck[] = [];
  alerts.forEach(({ check }, i) => {
    const decision = decisions[i] ?? 'ERROR';
    if (decision !== 'omit') checks.push({ ...check, result: decision });
  });
  const start = page * pageSize;
  return <>
    <Field label="ZAP · Traditional JSON Report (≤ 8 MiB)">
      <input type="file" accept=".json,application/json" disabled={saving || preview === 'reading'} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void read(file);
      }} />
    </Field>
    {preview === 'reading' && <p role="status">{t('Reading…', 'Đang đọc…')}</p>}
    {preview === 'format' && <p role="alert" className="n52-notice">{t('Invalid ZAP Traditional JSON report. Check the report format and alert fields.', 'Tệp ZAP Traditional JSON không hợp lệ. Kiểm tra định dạng và các trường cảnh báo.')}</p>}
    {preview === 'size' && <p role="alert" className="n52-notice">{t('File exceeds 8 MiB.', 'Tệp vượt quá 8 MiB.')}</p>}
    {preview === 'limit' && <p role="alert" className="n52-notice">{t('More than 1,000 distinct alerts. Split the report before importing.', 'Hơn 1.000 cảnh báo riêng biệt. Hãy chia nhỏ báo cáo trước khi nhập.')}</p>}
    {report && <>
      <p role="status"><strong>{t(`${alerts.length} distinct alerts`, `${alerts.length} cảnh báo sau khi gộp`)}</strong></p>
      <p className="n52-note">{t('Excluded', 'Đã loại')}: {report.outside} {t('other or invalid URLs', 'URL khác nguồn hoặc không hợp lệ')} · {report.unmatched} {t('unmatched routes', 'không khớp danh mục')} · {report.unsupported} {t('unsupported rules', 'chưa hỗ trợ luật')} · {report.informational} {t('informational or false positives', 'chỉ cung cấp thông tin hoặc báo nhầm')}.</p>
      {alerts.length === 0 ? <p className="n52-notice">{t('Nothing to import. Absence of alerts does not establish a pass.', 'Không có mục phù hợp để nhập. Không có cảnh báo không đồng nghĩa với đạt.')}</p> : <>
        <p>{t('Check the original evidence before confirming a problem. Unreviewed alerts stay unclear. An absent alert is never a pass.', 'Đối chiếu bằng chứng gốc trước khi xác nhận lỗi. Mục chưa xác minh sẽ lưu là Chưa rõ. Mục vắng mặt không được tính là Đạt.')}</p>
        <Table head={[t('Alert', 'Cảnh báo'), t('Risk', 'Rủi ro'), t('Confidence', 'Độ tin cậy'), t('Decision', 'Kết luận')]}>
          {alerts.slice(start, start + pageSize).map(({ check, count, confidence: level }, offset) => {
            const index = start + offset;
            const label = zapLabel(check.rule_id, t);
            return <tr key={index}>
              <td><strong>{label}</strong><small><code>{check.method} {check.endpoint}</code> × {count}</small></td>
              <td data-label={t('Risk', 'Rủi ro')}><SeverityBadge severity={check.severity} /></td>
              <td data-label={t('Confidence', 'Độ tin cậy')}>{confidence[level]}</td>
              <td><select className="n52-inline" disabled={saving} aria-label={`${t('Decision', 'Kết luận')}: ${label} ${check.method} ${check.endpoint}`} value={decisions[index] ?? 'ERROR'} onChange={event => setDecisions({ ...decisions, [index]: event.target.value as Decision })}>
                <option value="ERROR">{t('Unclear', 'Chưa rõ')}</option>
                <option value="FAIL">{t('Verified issue', 'Đã xác minh lỗi')}</option>
                <option value="omit">{t('Do not import', 'Không nhập')}</option>
              </select></td>
            </tr>;
          })}
        </Table>
        {alerts.length > pageSize && <div className="n52-actions">
          <button type="button" className="n52-btn" disabled={!page} onClick={() => setPage(page - 1)}>{t('Previous', 'Trang trước')}</button>
          {page + 1} / {Math.ceil(alerts.length / pageSize)}
          <button type="button" className="n52-btn" disabled={start + pageSize >= alerts.length} onClick={() => setPage(page + 1)}>{t('Next', 'Trang sau')}</button>
        </div>}
        <div className="n52-actions"><button type="button" className="n52-btn n52-btn-primary" disabled={saving || !checks.length} onClick={() => onSave({ checks })}>
          <FileUp size={16} aria-hidden />{saving ? t('Saving…', 'Đang lưu…') : t(`Save ${checks.length} alerts`, `Lưu ${checks.length} cảnh báo`)}
        </button></div>
      </>}
    </>}
  </>;
}
