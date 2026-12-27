// Open and recently closed requests, kept in the browser so that a reload or a second
// window never takes work away. Typed credentials and files are never written.
import { requestSchema, withoutSecrets, type ApiRequest } from '../../../../shared/client/model.ts';

export type Tab = { key: string; name: string; draft: ApiRequest; item: string | null; collection: string | null; revision: number; saved: string | null };
// `active` and `environment` belong to one window and are kept apart; old stores still carry them.
export type Drafts = { tabs: Tab[]; closed: Tab[]; active: string; environment: string };

export const keptClosed = 10;
const stored = (tab: Tab): Tab => ({ ...tab, draft: withoutSecrets(tab.draft).request });
export const writeDrafts = (tabs: Tab[], closed: Tab[]) => JSON.stringify({ tabs: tabs.map(stored), closed: closed.map(stored) });

export function readDrafts(text: string | null): Drafts | null {
  try {
    const found = JSON.parse(text ?? '') as Partial<Drafts>;
    const valid = (list: unknown) => Array.isArray(list) ? (list as Tab[]).filter(tab => typeof tab?.key === 'string' && requestSchema.safeParse(tab.draft).success) : [];
    return { tabs: valid(found.tabs), closed: valid(found.closed), active: String(found.active ?? ''), environment: String(found.environment ?? '') };
  } catch {
    return null; // nothing stored, or from an older version
  }
}

// Takes over what another window wrote. An entry that says the same stays as it is here, with the
// credentials typed into it; the list itself stays the same object when nothing differs.
export function follow(mine: Tab[], theirs: Tab[]): Tab[] {
  const known = new Map(mine.map(tab => [tab.key, tab]));
  const next = theirs.map(other => {
    const tab = known.get(other.key);
    return tab && JSON.stringify(stored(tab)) === JSON.stringify(other) ? tab : other;
  });
  return next.length === mine.length && next.every((tab, index) => tab === mine[index]) ? mine : next;
}
