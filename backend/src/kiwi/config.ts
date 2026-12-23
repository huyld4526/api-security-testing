import { numericId } from './validate.ts';

export type Config = {
  base: URL;
  username: string;
  password: string;
  plan: number;
  build: number;
  manager: number | string;
};

export function config(): Config | null {
  const { KIWI_URL, KIWI_USERNAME, KIWI_PASSWORD, KIWI_PLAN_ID, KIWI_BUILD_ID, KIWI_MANAGER_ID } = process.env;
  const base = URL.parse(KIWI_URL ?? '');
  const plan = numericId(KIWI_PLAN_ID);
  const build = numericId(KIWI_BUILD_ID);
  const manager = KIWI_MANAGER_ID ? numericId(KIWI_MANAGER_ID) : KIWI_USERNAME;
  if (!base || !plan || !build || !manager || !KIWI_USERNAME || !KIWI_PASSWORD) return null;
  if (base.username || base.password || base.search || base.hash) return null;
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))) return null;
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  return { base, username: KIWI_USERNAME, password: KIWI_PASSWORD, plan, build, manager };
}
