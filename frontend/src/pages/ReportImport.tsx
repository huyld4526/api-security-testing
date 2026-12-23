import { useState, type FormEvent } from 'react';
import { FileUp } from 'lucide-react';
import { importSchema, type ReportInput } from '../../../shared/report.ts';
import { categories, createReport, fetchTargets, methods, observations, results, severities } from '../lib/api';
import { useLanguage, type LanguageContextValue } from '../lib/i18n';
import { EmptyState, PageHeading, RequestError, ResourceView, useResource } from '../components/ReportUI';

const maxInputSize = 512 * 1024;
const example = `{
  "run": {
    "source_run_id": "demo:101",
    "started_at": "2026-12-10T08:00:00Z",
    "finished_at": "2026-12-10T08:01:00Z"
  },
  "checks": [
    {
      "rule_id": "require-sign-in",
      "method": "GET",
      "endpoint": "/profile",
      "category": "AUTHN",
      "severity": "HIGH",
      "result": "PASS",
      "status_code": 401,
      "evidence": { "actor": "SYSTEM", "expected": "DENIED", "observed": "DENIED" }
    }
  ]
}`;

function parseChecks(text: string, version: string, t: LanguageContextValue['t']): ReportInput | { error: string } {
  if (text.length > maxInputSize) return { error: t('The report is too large (limit: 512 KiB).', 'Báo cáo quá lớn (giới hạn 512 KiB).') };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: t('Enter valid JSON.', 'Hãy nhập JSON hợp lệ.') };
  }
  const validated = importSchema.safeParse(parsed);
  if (!validated.success) {
    const issue = validated.error.issues[0];
    if (issue.code === 'unrecognized_keys') return { error: t('Unsupported fields. Never include credentials or raw evidence.', 'Trường không hỗ trợ. Không gửi thông tin đăng nhập hoặc bằng chứng thô.') };
    const [field, index, checkField] = issue.path;
    if (field === 'run') return { error: t('Check the source run ID and timestamp order (ISO 8601 with timezone).', 'Kiểm tra mã lần chạy và thứ tự thời gian (ISO 8601 kèm múi giờ).') };
    if (field === 'checks' && typeof index === 'number') {
      return { error: `${t('Invalid check', 'Mục kiểm tra không hợp lệ')} ${index + 1}${typeof checkField === 'string' ? `: ${checkField}` : ''}. ${t('See the JSON format below.', 'Xem định dạng JSON bên dưới.')}` };
    }
    return { error: t('Provide 1–1000 checks and a valid version UUID if specified.', 'Cần 1–1000 ca và UUID phiên bản hợp lệ nếu có.') };
  }
  if (validated.data.target_version_id !== undefined && validated.data.target_version_id !== version) {
    return { error: t('The JSON targets a different version. Select the matching version or remove target_version_id from the JSON.', 'JSON chỉ định một phiên bản khác. Hãy chọn phiên bản phù hợp hoặc xóa target_version_id khỏi JSON.') };
  }
  return validated.data;
}

export function ReportImport({ onImported }: { onImported: (id: string) => void }) {
  const { t } = useLanguage();
  const targets = useResource(fetchTargets);
  const [version, setVersion] = useState('');
  const [text, setText] = useState('');
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [requestError, setRequestError] = useState<{ error: unknown } | null>(null);

  async function readFile(file: File) {
    setValidationError('');
    setRequestError(null);
    if (file.size > maxInputSize) {
      setValidationError(t('The report is too large (limit: 512 KiB).', 'Báo cáo quá lớn (giới hạn 512 KiB).'));
      return;
    }
    setReading(true);
    try {
      setText(await file.text());
    } catch {
      setValidationError(t('Could not read the selected file.', 'Không thể đọc tệp đã chọn.'));
    } finally {
      setReading(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError('');
    setRequestError(null);
    const parsed = parseChecks(text, version, t);
    if ('error' in parsed) {
      setValidationError(parsed.error);
      return;
    }
    setSaving(true);
    try {
      const report = await createReport(version, parsed);
      onImported(report.id);
    } catch (error) {
      setRequestError({ error });
    } finally {
      setSaving(false);
    }
  }

  return <div className="flow-page">
    <PageHeading section={t('TARGETS & REPORTS', 'MỤC TIÊU VÀ BÁO CÁO')}
      title={t('Import a completed report', 'Nhập báo cáo đã hoàn tất')}
      description={t('Choose a registered target version and import results from a run that has already finished. The portal does not contact targets.', 'Chọn phiên bản mục tiêu đã đăng ký và nhập kết quả từ lần kiểm thử đã hoàn tất. Cổng thông tin không kết nối đến mục tiêu.')} />
    <ResourceView state={targets.state} reload={targets.reload}>{data => {
      if (!data.some(target => target.versions.length)) return <section className="flow-card"><EmptyState>{t('No target versions are registered. A target version is required to import a report.', 'Chưa có phiên bản mục tiêu nào được đăng ký. Cần có phiên bản mục tiêu để nhập báo cáo.')}</EmptyState></section>;
      return <form className="flow-card report-section report-stack" onSubmit={submit}>
        <label className="report-field">
          <span className="flow-label">{t('Target version', 'Phiên bản mục tiêu')}</span>
          <select value={version} required disabled={saving} onChange={event => { setVersion(event.target.value); setRequestError(null); }}>
            <option value="">{t('Choose a target version', 'Chọn phiên bản mục tiêu')}</option>
            {data.filter(target => target.versions.length).map(target => <optgroup key={target.id} label={`${target.name} · ${target.application_type}`}>
              {target.versions.map(item => <option key={item.id} value={item.id}>{item.version_label} · {item.environment}</option>)}
            </optgroup>)}
          </select>
        </label>
        <label className="report-field">
          <span className="flow-label">{t('Read a local JSON file', 'Đọc tệp JSON trên máy')}</span>
          <input type="file" accept=".json,application/json" disabled={reading || saving} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void readFile(file);
          }} />
        </label>
        <label className="report-field">
          <span className="flow-label">{t('Report JSON (paste or review)', 'Báo cáo JSON (dán hoặc xem lại)')}</span>
          <textarea required rows={12} spellCheck={false} value={text} disabled={reading || saving} aria-describedby="import-json-hint" onChange={event => {
            setText(event.target.value);
            setValidationError('');
            setRequestError(null);
          }} />
        </label>
        <p className="report-note" id="import-json-hint">{t('Optional: run for retry-safe imports, status_code and structured evidence per check. Never include credentials or raw requests and responses.', 'Thêm run để tránh trùng khi nhập lại. Mỗi ca có thể kèm status_code và evidence theo mẫu. Không gửi thông tin đăng nhập hoặc yêu cầu, phản hồi thô.')}</p>
        <details className="report-help">
          <summary>{t('View JSON example and accepted values', 'Xem ví dụ JSON và các giá trị hợp lệ')}</summary>
          <div className="flow-request"><pre>{example}</pre></div>
          <dl className="report-values">
            <dt>method</dt><dd>{methods.join(', ')}</dd>
            <dt>category</dt><dd>{categories.join(', ')}</dd>
            <dt>severity</dt><dd>{severities.join(', ')}</dd>
            <dt>result</dt><dd>{results.join(', ')}</dd>
            <dt>actor</dt><dd>USER_A, USER_B, SYSTEM</dd>
            <dt>expected / observed</dt><dd>{observations.join(', ')}</dd>
          </dl>
        </details>
        {validationError && <div role="alert" className="report-message">{validationError}</div>}
        {requestError && <RequestError error={requestError.error} />}
        <div className="report-actions">
          <button className="report-button report-button-primary" type="submit" disabled={reading || saving || !version || !text}>
            <FileUp size={16} />{saving ? t('Saving report…', 'Đang lưu báo cáo…') : t('Save report', 'Lưu báo cáo')}
          </button>
          {reading && <span role="status">{t('Reading file…', 'Đang đọc tệp…')}</span>}
        </div>
      </form>;
    }}</ResourceView>
  </div>;
}
