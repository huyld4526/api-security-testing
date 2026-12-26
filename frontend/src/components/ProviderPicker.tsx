import { useState, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import { fetchProviders } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { useCan } from '../lib/session';
import { ResourceView, useResource } from './ReportUI';

// The same choice everywhere a model is called: local by default, external only for an
// administrator who confirms what leaves the machine.
export function ProviderPicker({ action, busyLabel, sent, localNote, onRun }: {
  action: string;
  busyLabel?: string;
  sent: string;
  localNote: ReactNode;
  onRun: (provider: string, confirmed: boolean) => Promise<void>;
}) {
  const { t } = useLanguage();
  const providers = useResource(fetchProviders);
  const isAdmin = useCan('ADMIN');
  const [chosen, setChosen] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  return <ResourceView state={providers.state} reload={providers.reload}>{data => {
    const provider = data.find(item => item.id === chosen) ?? data[0];
    const blocked = provider.external && !isAdmin;
    return <div className="report-stack">
      <div className="report-actions">
        <select aria-label={t('Language model', 'Mô hình ngôn ngữ')} value={provider.id} onChange={event => { setChosen(event.target.value); setConfirmed(false); }}>
          {data.map(item => <option key={item.id} value={item.id}>{item.external ? t('External service', 'Dịch vụ bên ngoài') : t('This machine (Ollama)', 'Trên máy này (Ollama)')} · {item.model}</option>)}
        </select>
        <button type="button" className="report-button report-button-primary" disabled={busy || Boolean(provider.problem) || blocked || (provider.external && !confirmed)}
          onClick={() => { setBusy(true); void onRun(provider.id, confirmed).finally(() => { setBusy(false); setConfirmed(false); }); }}>
          <Sparkles size={15} />{busy && busyLabel ? busyLabel : action}</button>
        {provider.problem && <button type="button" className="report-button" onClick={providers.reload}>{t('Check again', 'Kiểm tra lại')}</button>}
      </div>
      {provider.problem && <p className="report-message" role="status">{provider.problem}</p>}
      {provider.external ? blocked
        ? <p className="report-note">{t('Only an administrator can use an external provider.', 'Chỉ quản trị viên được dùng dịch vụ bên ngoài.')}</p>
        : <label className="report-message"><span><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} /> {sent}</span></label>
        : <p className="report-note">{localNote}</p>}
    </div>;
  }}</ResourceView>;
}
