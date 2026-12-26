import { numericId } from './validate.ts';

export type Config = {
  base: URL;
  username: string;
  password: string;
  plan: number;
  build: number;
  manager: number | string;
};

// "<target version id>:<test plan>:<build>", separated by commas. Each version has its own
// plan and build, so results of one version are never recorded under another.
function targets(value: string) {
  const entries = new Map<string, { plan: number; build: number }>();
  for (const entry of value.split(',').map(item => item.trim()).filter(Boolean)) {
    const [version, plan, build, ...rest] = entry.split(':');
    const ids = { plan: numericId(plan), build: numericId(build) };
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(version) || !ids.plan || !ids.build || rest.length || entries.has(version)) return null;
    entries.set(version, ids as { plan: number; build: number });
  }
  return entries;
}

// null: Kiwi is not configured for this target version.
export function config(versionId: string, env: NodeJS.ProcessEnv = process.env): Config | null {
  const { KIWI_URL, KIWI_USERNAME, KIWI_PASSWORD, KIWI_TARGETS, KIWI_MANAGER_ID } = env;
  const base = URL.parse(KIWI_URL ?? '');
  const target = targets(KIWI_TARGETS ?? '')?.get(versionId);
  const manager = KIWI_MANAGER_ID ? numericId(KIWI_MANAGER_ID) : KIWI_USERNAME;
  if (!base || !target || !manager || !KIWI_USERNAME || !KIWI_PASSWORD) return null;
  if (base.username || base.password || base.search || base.hash) return null;
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))) return null;
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  return { base, username: KIWI_USERNAME, password: KIWI_PASSWORD, ...target, manager };
}
