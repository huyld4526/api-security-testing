// Ctrl+K: every saved request and open tab, found by typing and opened with the keyboard.
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { fetchRequests, type RequestInfo } from '../../lib/client';
import { useLanguage } from '../../lib/i18n';
import { useResource } from '../../lib/resource';
import { EmptyState, Modal, ResourceView } from '../../ui/kit';

export type Found = Omit<RequestInfo, 'collection_id'> & { collection_id: string | null };

// "don hang" finds "Đơn hàng".
const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replaceAll('đ', 'd');
const shownAtMost = 50;

export function Finder({ drafts, onOpen, onClose }: { drafts: Found[]; onOpen: (found: Found) => void; onClose: () => void }) {
  const { t } = useLanguage();
  const { state, reload } = useResource(fetchRequests);
  return <Modal wide title={t('Find a request', 'Tìm request')} onClose={onClose}>
    <ResourceView state={state} reload={reload}>{saved => <Results entries={[...drafts, ...saved]} onOpen={onOpen} />}</ResourceView>
  </Modal>;
}

function Results({ entries, onOpen }: { entries: Found[]; onOpen: (found: Found) => void }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const indexed = useMemo(() => entries.map(entry => ({ entry, name: fold(entry.name), all: fold(`${entry.name} ${entry.method} ${entry.url} ${entry.path}`) })), [entries]);
  const found = useMemo(() => {
    const wanted = fold(query).trim();
    const words = wanted.split(/\s+/);
    // A name that begins with the words comes first, then names that hold them, then the rest.
    const rank = (name: string) => name.startsWith(wanted) ? 0 : words.every(word => name.includes(word)) ? 1 : 2;
    return indexed.filter(item => words.every(word => item.all.includes(word))).sort((a, b) => rank(a.name) - rank(b.name)).map(item => item.entry);
  }, [indexed, query]);
  const shown = found.slice(0, shownAtMost);
  useEffect(() => { document.getElementById(`n52-found-${at}`)?.scrollIntoView({ block: 'nearest' }); }, [at]);
  function key(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (shown.length) setAt((at + (event.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length);
    } else if (event.key === 'Enter' && shown[at] && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onOpen(shown[at]);
    }
  }
  return <div className="n52-stack">
    <input className="n52-search n52-find" type="search" role="combobox" aria-expanded="true" aria-controls="n52-found" aria-activedescendant={shown.length ? `n52-found-${at}` : undefined}
      aria-label={t('Name, address, method or folder', 'Tên, địa chỉ, phương thức hoặc thư mục')} placeholder={t('Name, address, method or folder', 'Tên, địa chỉ, phương thức hoặc thư mục')}
      autoComplete="off" spellCheck={false} ref={node => { node?.setAttribute('autofocus', ''); node?.focus(); }} value={query} onChange={event => { setQuery(event.target.value); setAt(0); }} onKeyDown={key} />
    <p className="n52-note" role="status">{t(`${found.length} request(s)`, `${found.length} request`)}{found.length > shownAtMost && t(`, the first ${shownAtMost} shown`, `, hiện ${shownAtMost} mục đầu`)} · {t('↑ ↓ to choose, Enter to open', '↑ ↓ để chọn, Enter để mở')}</p>
    {shown.length ? <ul id="n52-found" className="n52-found" role="listbox" aria-label={t('Requests found', 'Request tìm thấy')}>
      {shown.map((entry, index) => <li key={entry.id} id={`n52-found-${index}`} role="option" aria-selected={index === at} onMouseMove={() => setAt(index)} onClick={() => onOpen(entry)}>
        <b className={`n52-method-${entry.method.toLowerCase()}`}>{entry.method}</b>
        <span><strong>{entry.name}</strong><small>{entry.path}</small><small>{entry.url}</small></span></li>)}
    </ul> : <EmptyState>{t('No request matches.', 'Không có request nào khớp.')}</EmptyState>}
  </div>;
}
