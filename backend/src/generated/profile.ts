import { readdir, readFile } from 'node:fs/promises'
import { z } from 'zod'
import { endpointTemplate } from '../../../shared/report.ts'

// What the runner must know about a lab to turn an approved idea into real requests.
// One file per application: targets/<name>/lab-profile.json. Synthetic lab accounts only.
const name = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/)
const values = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
const profileSchema = z.strictObject({
  target_id: z.guid(),
  login: z.strictObject({ path: endpointTemplate, username_field: z.string(), password_field: z.string(), token_field: z.string() }),
  accounts: z.record(name, z.strictObject({ password: z.string(), params: z.record(z.string(), z.string().regex(/^[A-Za-z0-9._~-]+$/)) })),
  // The account that makes the requests, another ordinary account, and an administrator.
  actor: name, other: name, admin: name.optional(),
  admin_operations: z.array(z.string()),
  sensitive_fields: z.array(z.string()),
  privileged_values: values,
  // Keyed by "METHOD /path". {{account}} and {{unique}} are filled in per request.
  bodies: z.record(z.string(), values),
  invalid_bodies: z.record(z.string(), values),
}).refine(p => [p.actor, p.other, ...(p.admin ? [p.admin] : [])].every(account => Object.hasOwn(p.accounts, account)), 'Unknown account name')

export type LabProfile = z.infer<typeof profileSchema>

export async function labProfile(targetId: string): Promise<LabProfile | null> {
  const directory = new URL('../../../targets/', import.meta.url)
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const text = await readFile(new URL(`${entry.name}/lab-profile.json`, directory), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null
      throw error
    })
    if (text === null) continue
    const profile = profileSchema.parse(JSON.parse(text))
    if (profile.target_id === targetId) return profile
  }
  return null
}
