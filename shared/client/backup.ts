import { z } from 'zod'
import { newCollectionSchema, variablesSchema, type Collection, type Environment, type NewItem, type Variable } from './model.ts'

// One file with every collection and environment, to put back after a mistake.
// Values of secret variables are never part of it.
export const backupSchema = z.strictObject({
  format: z.literal('n52-backup'), version: z.literal(1), exported_at: z.string().max(40),
  collections: z.array(newCollectionSchema).max(500),
  environments: z.array(z.strictObject({ name: z.string().trim().min(1).max(200), variables: variablesSchema })).max(200),
})
export type Backup = z.infer<typeof backupSchema>
export const isBackup = (document: unknown) => typeof document === 'object' && document !== null && 'format' in document && document.format === 'n52-backup'

export function itemsOf(source: Collection, parent: string | null): NewItem[] {
  return source.items.filter(item => item.parent_id === parent).map(item => item.kind === 'request'
    ? { kind: 'request', name: item.name, definition: item.definition }
    : { kind: 'folder', name: item.name, definition: item.definition, items: itemsOf(source, item.id) })
}
const hidden = (variables: Variable[]) => variables.map(item => item.secret ? { ...item, value: '' } : item)

// Whether restoring would only make a second copy of what is there.
export function alreadyThere(saved: Backup['collections'][number], present: Collection) {
  return JSON.stringify(makeBackup([present], []).collections[0]) === JSON.stringify(saved)
}

// Checked on the way out as well: a file that cannot be restored is worse than an error now.
export function makeBackup(collections: Collection[], environments: Environment[]): Backup {
  return backupSchema.parse({
    format: 'n52-backup', version: 1, exported_at: new Date().toISOString(),
    collections: collections.map(source => ({ name: source.name, definition: source.definition, variables: hidden(source.variables), items: itemsOf(source, null) })),
    environments: environments.map(({ name, variables }) => ({ name, variables: hidden(variables) })),
  })
}
