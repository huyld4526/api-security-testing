import { z } from 'zod'
import { endpointTemplate, type categories, type methods, type severities } from './report.ts'

// Adding an API of your own and the test accounts used to check who can read what.
export const environments = ['DEV', 'TEST', 'STAGING'] as const
const label = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\x00-\x1f\x7f]+$/)
export const newApiSchema = z.strictObject({
  // Either a new application or a further version of an existing one.
  target_id: z.guid().optional(), name: label(80).optional(),
  version_label: label(40), environment: z.enum(environments), base_url: z.string().trim().min(1).max(300),
  // The person confirms that the owner of the API agreed to be tested.
  authorized: z.literal(true),
}).refine(api => Boolean(api.target_id) !== Boolean(api.name))
export type NewApi = z.infer<typeof newApiSchema>
export const addressSchema = z.strictObject({ base_url: z.string().trim().min(1).max(300) })

export const slots = ['user-a', 'user-b', 'admin'] as const
export type Slot = typeof slots[number]
const field = z.string().trim().min(1).max(100).regex(/^[\w.-]+$/)
export const authSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('bearer') }),
  // An API key or a session cookie: the value is sent as it is in the named header.
  z.strictObject({ kind: z.literal('header'), name: z.string().trim().regex(/^[A-Za-z][A-Za-z0-9-]{0,60}$/) }),
  // token_field may point into the answer: "data.access_token".
  z.strictObject({ kind: z.literal('login'), path: endpointTemplate, username_field: field, password_field: field, token_field: field }),
])
export type Auth = z.infer<typeof authSchema>
// IDs that belong to an account, by parameter name. They end up in a URL.
export const objectValue = /^[A-Za-z0-9._~@-]{1,200}$/
const objects = z.record(z.string().regex(/^[\w.-]{1,64}$/), z.string().trim().regex(objectValue)).refine(value => Object.keys(value).length <= 50)
export const accessInputSchema = z.strictObject({
  auth: authSchema,
  admin_operations: z.array(z.string().max(220).regex(/^GET \/\S*$/)).max(300),
  accounts: z.array(z.strictObject({
    slot: z.enum(slots), username: z.string().trim().min(1).max(200).optional(),
    // Left out when the stored one stays.
    secret: z.string().min(1).max(8000).regex(/^[^\x00-\x1f\x7f]+$/).optional(), objects,
  })).min(1).max(3).refine(list => new Set(list.map(item => item.slot)).size === list.length),
}).refine(input => input.auth.kind !== 'login' || input.accounts.every(account => account.username), { path: ['accounts'] })
export type AccessInput = z.infer<typeof accessInputSchema>
export type AccessProfile = { auth: Auth; admin_operations: string[]; accounts: { slot: Slot; username: string | null; objects: Record<string, string> }[] }

type T = (en: string, vi: string) => string
// Why a check ended the way it did. Stored by its key, shown in the reader's language.
const notes = {
  leaked: ['Signed in as user A, the data of user B could still be read.', 'Đăng nhập bằng người dùng A vẫn đọc được dữ liệu của người dùng B.'],
  'open-access': ['The same data was returned without signing in.', 'Không đăng nhập vẫn nhận được đúng dữ liệu này.'],
  'token-ignored': ['The same data was returned for a token that is not valid.', 'Token không hợp lệ vẫn nhận được đúng dữ liệu này.'],
  'admin-open': ['An ordinary account received the answer meant for administrators.', 'Tài khoản thường nhận được dữ liệu dành cho quản trị viên.'],
  'secret-fields': ['The answer contains fields that should never leave the server.', 'Phản hồi chứa trường không bao giờ nên gửi ra ngoài.'],
  refused: ['The API refused the request.', 'API đã từ chối yêu cầu.'],
  'other-content': ['The API answered with success, but without the protected data.', 'API trả mã thành công nhưng không kèm dữ liệu cần bảo vệ.'],
  clean: ['No such field was found in the answer.', 'Không thấy trường nào như vậy trong phản hồi.'],
  'login-failed': ['A test account could not sign in. Check its credentials.', 'Tài khoản thử không đăng nhập được. Hãy kiểm tra lại thông tin đăng nhập.'],
  'control-failed': ['The rightful account could not read this either, so nothing can be concluded. Its token may have expired.', 'Chính tài khoản có quyền cũng không đọc được nên không thể kết luận. Có thể token đã hết hạn.'],
  'no-object': ['No object of the test account was found. Enter its ID by hand.', 'Không tìm được dữ liệu thuộc về tài khoản thử. Hãy điền ID thủ công.'],
  shared: ['Both accounts see the same list, so this looks like common data that nobody owns.', 'Hai tài khoản thấy cùng một danh sách, có vẻ đây là dữ liệu dùng chung nên không có quyền sở hữu để kiểm tra.'],
  generic: ['Both accounts get the same content, so ownership cannot be told apart.', 'Hai tài khoản nhận nội dung giống nhau nên không phân biệt được chủ sở hữu.'],
  public: ['This is readable without signing in, so it is not a matter of ownership. See the sign-in check.', 'Dữ liệu này đọc được khi không đăng nhập nên chưa thể kết luận về quyền sở hữu. Xem mục kiểm tra đăng nhập.'],
  partial: ['Only part of the data matches. A person has to look at it.', 'Chỉ trùng một phần dữ liệu, cần người xem lại.'],
  empty: ['The answer was empty, so there was nothing to compare.', 'Phản hồi rỗng nên không có gì để so sánh.'],
  unexpected: ['The API answered with an error or limited the requests.', 'API trả lỗi hoặc giới hạn số yêu cầu.'],
} as const satisfies Record<string, readonly [string, string]>
export type Note = keyof typeof notes
export const noteText = (description: string, t: T) => {
  const note = notes[description.replace(/^note:/, '') as Note]
  return description.startsWith('note:') && note ? t(note[0], note[1]) : null
}

// Why an operation of the description has no check.
const skips = {
  method: ['It changes data. Only reading (GET) is automated.', 'Thao tác này làm thay đổi dữ liệu. Hiện chỉ tự động kiểm tra thao tác đọc (GET).'],
  account: ['Add a second test account to check ownership.', 'Cần thêm tài khoản thử thứ hai để kiểm tra quyền sở hữu.'],
  admin: ['Add an administrator account to check this one.', 'Cần thêm tài khoản quản trị để kiểm tra thao tác này.'],
  parameter: ['Fill in this parameter for the test accounts', 'Cần điền tham số này cho các tài khoản thử'],
  limit: ['The plan is full. Split the API into two versions.', 'Đã đủ số lượng tối đa. Hãy tách API thành hai phiên bản.'],
} as const satisfies Record<string, readonly [string, string]>
export type Skip = keyof typeof skips
export const skipText = (reason: Skip, t: T) => t(skips[reason][0], skips[reason][1])

// What will be checked with the test accounts of a version, and what is left out.
export type CheckedRoute = { method: typeof methods[number]; path: string }
export type CheckKind = 'ownership' | 'no-session' | 'invalid-token' | 'admin' | 'secret-fields'
export type AccessTest = {
  name: string; kind: CheckKind; path: string; query: string[]; reader: Slot
  routes: CheckedRoute[]; accounts: string[]; requests: number
  checks: [CheckedRoute & { rule: string; category: typeof categories[number]; severity: typeof severities[number] }]
}
export type Skipped = CheckedRoute & { reason: Skip; detail?: string }
export type Parameter = { key: string; path: string; automatic: boolean }
export type AccessPlan = {
  profile: AccessProfile | null; tests: AccessTest[]; skipped: Skipped[]; parameters: Parameter[]
  readable: string[]; suggested_admin: string[]; login_paths: string[]
  // How many operations the description has, and whether it never mentions signing in.
  operations: number; undeclared: boolean
}
