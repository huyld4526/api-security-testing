import assert from 'node:assert/strict'
import { test } from 'node:test'
import { previewZap, zapLabel } from '../../shared/zap.ts'
import { fingerprint, reportSchema } from '../src/reports/schema.ts'

const origin = 'https://mobile.example.test'
const get = (path: string) => ({ method: 'GET' as const, path })
const route = get('/orders/{id}')
const instance = { uri: `${origin}/api/orders/private-id?token=private-token`, method: 'GET', evidence: 'private-body' }
const alert = { pluginid: '10035', alertRef: '10035-1', riskcode: '1', confidence: '4', instances: [instance] }
const report = (...alerts: unknown[]) => ({ site: [{ '@name': origin, alerts }] })
function read(document: unknown, operations = [route]) {
  const preview = previewZap(document, origin + '/api', operations)
  assert.ok(typeof preview === 'object')
  return preview
}

test('ZAP imports expose only catalog data and merge repeated alerts without confirming them', () => {
  const result = read(report(alert, { ...alert, name: 'private-title', riskcode: 2, confidence: 1,
    instances: [{ ...instance, uri: `${origin}/api/orders/42#private` }] }))
  assert.deepEqual(result.alerts, [{ count: 2, confidence: 1, check: {
    method: 'GET', endpoint: '/orders/{id}', severity: 'MEDIUM', category: 'SECURITY_HEADERS', rule_id: 'zap-10035-1', result: 'ERROR',
  } }])
  assert.doesNotMatch(JSON.stringify(result), /private/)
  const { checks } = reportSchema.parse({ target_version_id: '20000000-0000-0000-0000-000000000003', checks: result.alerts.map(a => a.check) })
  const renamed = read(report(alert, { ...alert, alertRef: '10035-2' }), [get('/orders/{orderId}')]).alerts
  assert.equal(fingerprint(checks[0]), fingerprint(renamed[0].check))
  assert.notEqual(fingerprint(checks[0]), fingerprint(renamed[1].check))
  assert.match(zapLabel(checks[0].rule_id, en => en)!, /Strict-Transport-Security/)
  assert.equal(zapLabel('require-sign-in', en => en), null)
})

test('both the report site and each instance must match; unknown paths and methods never become checks', () => {
  const data = report({ ...alert, instances: [
    ...['http://mobile.example.test/api/orders/42', `${origin}:9000/api/orders/42`, 'https://other.test/api/orders/42',
      'https://user@mobile.example.test/api/orders/42', `${origin}/api/orders/%2F`, `${origin}/other/../api/orders/42`,
      `${origin}/orders/42`, `${origin}/api/orders/`].map(uri => ({ method: 'GET', uri })),
    { ...instance, method: 'POST' },
  ] })
  data.site.push({ '@name': 'https://other.test', alerts: [alert] })
  assert.deepEqual(read(data), { alerts: [], outside: 7, unmatched: 3, unsupported: 0, informational: 0 })
})

test('literal routes take priority, base paths are not duplicated and ambiguous templates are excluded', () => {
  const routes = [get('/api/orders/{id}'), get('/api/{section}/private-id')]
  assert.equal(read(report(alert), routes).unmatched, 1)
  const exact = '/api/orders/private-id'
  assert.equal(read(report(alert), [...routes, get(exact)]).alerts[0].check.endpoint, exact)
})

test('missing, informational, false positive and unknown alerts never imply a pass', () => {
  assert.deepEqual(read(report()).alerts, [])
  assert.deepEqual(read(report({ ...alert, riskcode: 0 }, { ...alert, confidence: '0' }, { ...alert, pluginid: '99999', alertRef: undefined })),
    { alerts: [], outside: 0, unmatched: 0, informational: 2, unsupported: 1 })
  for (const doc of [{}, report(alert, { ...alert, alertRef: 'bad' }), report({ ...alert, riskcode: '9' }), report({ ...alert, instances: [null] })]) {
    assert.equal(previewZap(doc, origin, [route]), 'format')
  }
})

test('the result limit applies after grouping, without silently truncating an import', () => {
  const items = Array.from({ length: 1000 }, (_, i) => ({ ...alert, alertRef: `10035-${i + 1}` }))
  assert.equal(read(report(...items, alert)).alerts.length, 1000)
  assert.equal(previewZap(report(...items, alert, { ...alert, alertRef: '10035-1001' }), origin + '/api', [route]), 'limit')
})
