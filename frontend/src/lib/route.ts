import { useSyncExternalStore } from 'react';

// Screens live in the URL hash, so Back, bookmarks and shared links work without server rules.
function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function decode(part: string) {
  try { return decodeURIComponent(part); } catch { return ''; }
}

export function useRoute(): string[] {
  return useSyncExternalStore(subscribe, () => window.location.hash).replace(/^#\/?/, '').split('/').map(decode);
}

export const link = (...parts: string[]) => `#/${parts.filter(Boolean).map(encodeURIComponent).join('/')}`;
export const go = (...parts: string[]) => { window.location.hash = link(...parts); };
