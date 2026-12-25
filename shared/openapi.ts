import { z } from 'zod'
import type { methods } from './report.ts'
import { suitesFor } from './suite.ts'

export type ApiOperation = {
  method: typeof methods[number]; path: string; operation_id: string | null
  auth: boolean
  parameters: { name: string; in: string; type: string; required: boolean }[]
  body: { name: string; type: string; required: boolean }[]
}
export const specImportSchema = z.strictObject({
  target_version_id: z.guid(),
  file_name: z.string().trim().min(1).max(200).regex(/^[^\x00-\x1f\\/]+$/),
  document: z.looseObject({}),
})

const template = (path: string) => path.replace(/\{[^}]+\}/g, '{}')

// Which checks of the repository's suites target this operation.
export function checksFor(version: { target_id: string; version_label: string }, operation: Pick<ApiOperation, 'method' | 'path'>) {
  return suitesFor(version).flatMap(suite => suite.tests.flatMap(test => test.checks)
    .filter(check => check.method === operation.method && template(check.path) === template(operation.path))
    .map(check => ({ category: check.category, tool: suite.tool })))
}

// A signed-in request that names one object is where missing ownership checks appear.
export const needsOwnershipCheck = (operation: ApiOperation, checks: ReturnType<typeof checksFor>) =>
  operation.auth && operation.path.includes('{') && !checks.some(check => check.category === 'API1_BOLA')
