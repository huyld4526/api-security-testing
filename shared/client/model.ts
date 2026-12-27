import { z } from 'zod'

// The API client: requests people write by hand, keep in collections and run together.
export const httpMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
const text = (max: number) => z.string().max(max)
const flag = z.boolean().default(true)
const pair = z.strictObject({ key: text(1000), value: text(20_000), enabled: flag, note: text(500).optional() })
export type Pair = z.infer<typeof pair>
// The content of a file is sent, never stored.
const part = pair.extend({ file: z.strictObject({ name: text(300), type: text(200), data: z.string().optional() }).optional() })

const credential = text(20_000).default('')
const line = text(2000).default('')
export const authSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('inherit') }),
  z.strictObject({ type: z.literal('none') }),
  z.strictObject({ type: z.literal('bearer'), token: credential }),
  z.strictObject({ type: z.literal('basic'), username: line, password: credential }),
  z.strictObject({ type: z.literal('apikey'), name: line, value: credential, in: z.enum(['header', 'query']).default('header') }),
  z.strictObject({ type: z.literal('oauth2'), grant: z.enum(['client_credentials', 'password', 'authorization_code']).default('client_credentials'),
    token_url: line, authorize_url: line, client_id: line, client_secret: credential, scope: line, username: line, password: credential,
    client_auth: z.enum(['header', 'body']).default('header') }),
])
export type RequestAuth = z.infer<typeof authSchema>
export type OAuth = Extract<RequestAuth, { type: 'oauth2' }>
export const bodySchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('none') }),
  z.strictObject({ type: z.literal('json'), text: text(2_000_000) }),
  z.strictObject({ type: z.literal('text'), text: text(2_000_000), media: text(200).default('text/plain') }),
  z.strictObject({ type: z.literal('form'), fields: z.array(pair).max(500) }),
  z.strictObject({ type: z.literal('multipart'), fields: z.array(part).max(200) }),
  z.strictObject({ type: z.literal('graphql'), query: text(500_000), variables: text(500_000) }),
])
export type RequestBody = z.infer<typeof bodySchema>

export const checkOperators = ['equals', 'not_equals', 'less', 'greater', 'contains', 'matches', 'exists', 'missing'] as const
export const checkSchema = z.strictObject({
  source: z.enum(['status', 'time', 'header', 'body', 'text']), path: text(500).default(''),
  op: z.enum(checkOperators), value: text(5000).default(''), enabled: flag,
})
export type Check = z.infer<typeof checkSchema>
export const captureSchema = z.strictObject({ source: z.enum(['body', 'header']), path: text(500), name: text(100), enabled: flag })
export type Capture = z.infer<typeof captureSchema>

const script = text(200_000).default('')
export const requestSchema = z.strictObject({
  method: z.enum(httpMethods), url: text(8000), params: z.array(pair).max(500).default([]), headers: z.array(pair).max(500).default([]),
  auth: authSchema.default({ type: 'inherit' }), body: bodySchema.default({ type: 'none' }),
  checks: z.array(checkSchema).max(200).default([]), captures: z.array(captureSchema).max(100).default([]),
  before: script, after: script, docs: text(50_000).default(''), redirects: z.boolean().default(true),
})
export type ApiRequest = z.infer<typeof requestSchema>
// What a folder or a whole collection hands down to its requests.
export const sharedSchema = z.strictObject({ auth: authSchema.default({ type: 'inherit' }), before: script, after: script, docs: text(50_000).default('') })
export type Shared = z.infer<typeof sharedSchema>

export const variableName = z.string().trim().min(1).max(100).regex(/^[^\s{}$][^{}\x00-\x1f]*$/)
export const variableSchema = z.strictObject({ name: variableName, value: text(20_000).default(''), secret: z.boolean().default(false) })
export type Variable = z.infer<typeof variableSchema>
export const variablesSchema = z.array(variableSchema).max(500).refine(list => new Set(list.map(item => item.name)).size === list.length, 'duplicate')

const itemName = z.string().trim().min(1).max(200)
export type NewItem = { kind: 'folder'; name: string; definition: Shared; items: NewItem[] } | { kind: 'request'; name: string; definition: ApiRequest }
const newItem: z.ZodType<NewItem, unknown> = z.lazy(() => z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('folder'), name: itemName, definition: sharedSchema, items: z.array(newItem).max(2000) }),
  z.strictObject({ kind: z.literal('request'), name: itemName, definition: requestSchema }),
]) as unknown as z.ZodType<NewItem>)
export const newCollectionSchema = z.strictObject({ name: itemName, definition: sharedSchema.default({ auth: { type: 'none' }, before: '', after: '', docs: '' }),
  variables: variablesSchema.default([]), items: z.array(newItem).max(2000).default([]) })
export type NewCollection = z.infer<typeof newCollectionSchema>
export const collectionChangeSchema = z.strictObject({ name: itemName, definition: sharedSchema, variables: variablesSchema, revision: z.int() })
export const addItemSchema = z.strictObject({ parent_id: z.guid().nullable(), item: newItem })
export const itemChangeSchema = z.strictObject({ name: itemName, definition: z.union([requestSchema, sharedSchema]), revision: z.int() })
export const itemMoveSchema = z.strictObject({ parent_id: z.guid().nullable(), before_id: z.guid().nullable() })
export const environmentSchema = z.strictObject({ name: itemName, variables: variablesSchema, revision: z.int().optional(),
  // Values of secret variables; kept for the person who sends them.
  secrets: z.record(variableName, text(20_000)).default({}) })

export type Item = { id: string; collection_id: string; parent_id: string | null; name: string; revision: number; changed_by?: string | null; changed_at?: string | null }
  & ({ kind: 'folder'; definition: Shared } | { kind: 'request'; definition: ApiRequest })
export type Collection = { id: string; name: string; revision: number; definition: Shared; variables: Variable[]; items: Item[] }
export type Environment = { id: string; name: string; revision: number; variables: Variable[]; filled: string[] }

export const cookieSchema = z.strictObject({ name: text(4096), value: text(8192), domain: text(300), host_only: z.boolean(), path: text(2000), secure: z.boolean(), expires: z.number().nullable() })
export type Cookie = z.infer<typeof cookieSchema>
export const sendSchema = z.strictObject({
  request: requestSchema, variables: z.record(z.string().max(200), text(200_000)), environment_id: z.guid().nullable(),
  cookies: z.array(cookieSchema).max(500), remember: z.boolean().default(false), name: text(200).default(''),
})
export type SendInput = z.infer<typeof sendSchema>
export type SentRequest = { method: string; url: string; headers: [string, string][]; body: string }
export type ApiResponse = {
  status: number; reason: string; headers: [string, string][]; body: string
  // True when `body` holds base64 because the bytes are not text.
  binary: boolean; time: number; size: number; truncated: boolean; url: string; redirects: number; sent: SentRequest
}
export type SendResult = { response: ApiResponse; cookies: Cookie[] } | { problem: string; missing?: string[] }
export type HistoryEntry = { id: string; name: string; method: string; url: string; status: number | null; time: number | null; problem: string | null; created_at: string; request: ApiRequest }

export const blankShared = (): Shared => ({ auth: { type: 'inherit' }, before: '', after: '', docs: '' })
export const blankRequest = (): ApiRequest => ({ method: 'GET', url: '', params: [], headers: [], auth: { type: 'inherit' }, body: { type: 'none' },
  checks: [], captures: [], before: '', after: '', docs: '', redirects: true })

// ---- What must not be stored in the clear

const onlyVariables = (value: string) => value.replace(/\{\{[^{}]+\}\}/g, '').replace(/^\s*(?:bearer|basic|token|apikey)\b/i, '').trim() === ''
export const secretHeader = /^(?:authorization|proxy-authorization|cookie|x-api-key|api-key|x-auth-token|x-access-token|x-csrf-token)$/i
export const secretName = (name: string) => /(?:password|passwd|secret|token|api_?key|private_?key|credential)$/i.test(name.replaceAll('-', '_')) && !/url$/i.test(name)
const secretParts = { bearer: ['token'], basic: ['password'], apikey: ['value'], oauth2: ['client_secret', 'password'] } as const

export function authWithoutSecrets(auth: RequestAuth): { auth: RequestAuth; dropped: number } {
  const copy: Record<string, unknown> = { ...auth }
  let dropped = 0
  if (auth.type in secretParts) for (const name of secretParts[auth.type as keyof typeof secretParts]) {
    if (copy[name] && !onlyVariables(String(copy[name]))) { copy[name] = ''; dropped++ }
  }
  return { auth: copy as RequestAuth, dropped }
}
// Credentials typed straight into a request work in the open tab and are dropped on saving.
export function withoutSecrets(request: ApiRequest): { request: ApiRequest; dropped: number } {
  const { auth, dropped } = authWithoutSecrets(request.auth)
  let count = dropped
  const clean = (pairs: Pair[], secret: (name: string) => boolean) => pairs.map(item => {
    if (!secret(item.key) || !item.value || onlyVariables(item.value)) return item
    count++
    return { ...item, value: '' }
  })
  const body: RequestBody = request.body.type === 'multipart'
    ? { ...request.body, fields: request.body.fields.map(item => item.file ? { ...item, file: { name: item.file.name, type: item.file.type } } : item) } : request.body
  return { request: { ...request, auth, body, headers: clean(request.headers, name => secretHeader.test(name)), params: clean(request.params, secretName) }, dropped: count }
}
