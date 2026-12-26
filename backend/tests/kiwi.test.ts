import assert from 'node:assert/strict'
import { test } from 'node:test'
import { config } from '../src/kiwi/config.ts'

const v1 = '20000000-0000-0000-0000-000000000003'
const v2 = '20000000-0000-0000-0000-000000000004'
const env = { KIWI_URL: 'https://localhost:9443', KIWI_USERNAME: 'sync', KIWI_PASSWORD: 'secret', KIWI_TARGETS: `${v1}:2:6, ${v2}:3:8` }

test('each target version is pushed to its own plan and build, and only those listed', () => {
  assert.deepEqual([v1, v2].map(id => { const c = config(id, env)!; return [c.plan, c.build] }), [[2, 6], [3, 8]])
  assert.equal(config('20000000-0000-0000-0000-000000000001', env), null)
  for (const KIWI_TARGETS of [undefined, '', `${v1}:2`, `${v1}:2:0`, `${v1}:2:6:1`, `${v1}:2:6,${v1}:3:8`, `v1:2:6`, `${v1}:2:6,broken`]) {
    assert.equal(config(v1, { ...env, KIWI_TARGETS }), null, String(KIWI_TARGETS))
  }
})
