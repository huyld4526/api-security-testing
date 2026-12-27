import { useState, type DragEvent, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, EllipsisVertical, Folder } from 'lucide-react';
import type { Collection, Item } from '../../../../shared/client/model.ts';
import { useLanguage } from '../../lib/i18n';
import { Modal } from '../../ui/kit';

export type TreeAction = 'open' | 'run' | 'settings' | 'rename' | 'copy' | 'delete' | 'folder' | 'request' | 'up' | 'down' | 'export' | 'security';
type Act = (action: TreeAction, item: Item | null) => void;

export function Tree({ collection, active, changed, canEdit, search, onAction, onMove }: { collection: Collection; active: string | null; changed: Set<string>; canEdit: boolean; search: string; onAction: Act; onMove: (id: string, parent: string | null, before: string | null) => void }) {
  const { t } = useLanguage();
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [over, setOver] = useState('');
  const wanted = search.trim().toLowerCase();
  const matches = (item: Item): boolean => !wanted || item.name.toLowerCase().includes(wanted) || (item.kind === 'request' && item.definition.url.toLowerCase().includes(wanted)) ||
    (item.kind === 'folder' && collection.items.some(child => child.parent_id === item.id && matches(child)));
  const drop = (event: DragEvent, item: Item | null) => {
    event.preventDefault();
    event.stopPropagation();
    setOver('');
    const id = event.dataTransfer.getData('text/n52-item');
    if (id && id !== item?.id) onMove(id, item?.kind === 'folder' ? item.id : item?.parent_id ?? null, item?.kind === 'request' ? item.id : null);
  };
  const allow = (event: DragEvent, id: string) => { if (canEdit && event.dataTransfer.types.includes('text/n52-item')) { event.preventDefault(); event.stopPropagation(); setOver(id); } };
  const level = (parent: string | null, depth: number): ReactNode => {
    const items = collection.items.filter(item => item.parent_id === parent && matches(item));
    return items.length > 0 && <ul>{items.map(item => {
      const open = item.kind === 'folder' && (Boolean(wanted) || !closed.has(item.id));
      return <li key={item.id}><div className={`n52-tree-row${active === item.id ? ' n52-current' : ''}${over === item.id ? ' n52-drop' : ''}`} style={{ paddingLeft: Math.min(depth, 6) * 16 }} draggable={canEdit}
        onDragStart={event => { event.dataTransfer.setData('text/n52-item', item.id); event.stopPropagation(); }} onDragOver={event => allow(event, item.id)} onDragLeave={() => setOver('')} onDrop={event => drop(event, item)}>
        {item.kind === 'folder' ? <button type="button" className="n52-tree-name" aria-expanded={open} onClick={() => setClosed(list => { const next = new Set(list); if (!next.delete(item.id)) next.add(item.id); return next; })}>{open ? <ChevronDown size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}<Folder size={18} aria-hidden /><span>{item.name}</span></button>
          : <button type="button" className="n52-tree-name" aria-current={active === item.id} title={item.definition.url} onClick={() => onAction('open', item)}><b className={`n52-method-${item.definition.method.toLowerCase()}`}>{item.definition.method}</b><span>{item.name}{changed.has(item.id) && <em aria-label={t('not saved', 'chưa lưu')}> •</em>}</span></button>}
        <ItemMenu item={item} canEdit={canEdit} onAction={onAction} />
      </div>{open && level(item.id, depth + 1)}</li>;
    })}</ul>;
  };
  return <div className="n52-tree" onDragOver={event => allow(event, 'root')} onDrop={event => drop(event, null)}>{level(null, 0) || <p className="n52-note">{wanted ? t('Nothing found.', 'Không tìm thấy.') : t('This collection is empty.', 'Bộ sưu tập này đang trống.')}</p>}</div>;
}

// A dialog instead of a floating menu: it works the same with a mouse, a finger and the keyboard.
export function ItemMenu({ item, canEdit, onAction, collectionName }: { item: Item | null; canEdit: boolean; onAction: Act; collectionName?: string }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const holds = !item || item.kind === 'folder';
  const actions: [TreeAction, string, boolean][] = [
    ['run', holds ? t('Run all requests', 'Chạy tất cả request') : t('Run', 'Chạy'), canEdit], ['request', t('New request here', 'Thêm request vào đây'), canEdit && holds], ['folder', t('New folder here', 'Thêm thư mục vào đây'), canEdit && holds],
    ['settings', t('Settings (authorization, variables, script)', 'Cài đặt (xác thực, biến, script)'), canEdit && holds], ['rename', t('Rename', 'Đổi tên'), canEdit && Boolean(item)], ['copy', t('Duplicate', 'Nhân bản'), canEdit && Boolean(item)],
    ['up', t('Move up', 'Chuyển lên'), canEdit && Boolean(item)], ['down', t('Move down', 'Chuyển xuống'), canEdit && Boolean(item)], ['security', t('Security test', 'Kiểm thử bảo mật'), canEdit && !item], ['export', t('Export for Postman', 'Xuất cho Postman'), !item], ['delete', t('Delete', 'Xóa'), canEdit],
  ];
  const shown = actions.filter(([, , allowed]) => allowed);
  const name = item?.name ?? collectionName ?? '';
  if (!shown.length) return null;
  return <><button type="button" className="n52-icon-btn" aria-label={t(`Actions for ${name}`, `Thao tác với ${name}`)} onClick={() => setOpen(true)}><EllipsisVertical size={18} aria-hidden /></button>
    {open && <Modal title={name} onClose={() => setOpen(false)}><div className="n52-menu-stack">{shown.map(([action, label]) => <button key={action} type="button" className="n52-btn" onClick={() => { setOpen(false); onAction(action, item); }}>{label}</button>)}</div></Modal>}</>;
}
