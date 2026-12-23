import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual, promisify } from "node:util";
import { z } from "zod";
import { localLab } from "../isolation/lab-profile.js";
import type { TrustedApprovalSource } from "../types/approval-source.types.js";
import { parsePolicyUtc } from "../validators/scope-policy.validator.js";
import { createExecutionPlan } from "./execution-plan.js";
import type { RuntimeContext } from "./runtime-authorization.js";

export const receiverImage = "crapi/crapi-web@sha256:b27d246c646bd33898e7d1d2095b6e7576c0993a7b81a73aa7386929493d7151";
const fixed = Object.freeze({
  projectId: "vnpt-n52-crapi-lab", targetId: "crapi-web-lab", targetRevision: "1",
  scopeId: "crapi-web-health",
});
const utc = z.string().refine(t => parsePolicyUtc(t) !== null);
const approval = z.strictObject({
  ticket: z.uuidv4(), subjectId: z.string().regex(/^win-[0-9a-f]{64}$/),
  projectId: z.literal(fixed.projectId), targetId: z.literal(fixed.targetId),
  targetRevision: z.literal(fixed.targetRevision), scopeId: z.literal(fixed.scopeId),
  scopeRevision: z.string().regex(/^[1-9][0-9]{0,3}$/).refine(s => Number(s) >= 3),
  origin: z.literal(localLab.origin),
  method: z.literal("GET"), path: z.literal(localLab.path), transport: z.literal(localLab.transport.kind),
  image: z.literal(receiverImage), status: z.literal("APPROVED"), expectedStatus: z.literal(200),
  maxRequests: z.literal(localLab.limits.maxRequests), requestTimeoutMs: z.literal(localLab.limits.requestTimeoutMs),
  executionTimeoutMs: z.literal(localLab.limits.executionTimeoutMs),
  validFrom: utc, expiresAt: utc, grantFrom: utc, grantUntil: utc,
}).refine(a => Date.parse(a.expiresAt) - Date.parse(a.validFrom) === localLab.scopeMs &&
  Date.parse(a.grantFrom) - Date.parse(a.validFrom) === 120000 &&
  Date.parse(a.grantUntil) - Date.parse(a.validFrom) === 1_620_000);

const labCodes = [
  "LAB_ACL", "LAB_LAYOUT", "LAB_INDEX", "LAB_APPROVAL", "LAB_GRANT", "LAB_BUDGET",
  "LAB_TICKET", "LAB_LOCK", "LAB_READ", "LAB_PLAN", "LAB_CONFIG", "LAB_START",
  "LAB_RECEIVER", "LAB_RUNTIME", "LAB_EVIDENCE", "LAB_RESULT",
] as const;
export type LabCode = typeof labCodes[number];
export class LabError extends Error {
  constructor(readonly code: LabCode) { super(code); }
}

export function labDiagnostic(error: unknown) {
  return error instanceof LabError && labCodes.includes(error.code) ? error.code : "LAB_INCOMPLETE";
}

function readerError(error: unknown) {
  const stderr = (error as { stderr?: string })?.stderr ?? "";
  const tag = stderr.match(/^(ELEVATED|LINK|PARENT|OWNER|ACL|MISSING_ACL|WRITABLE|LAYOUT|INDEX|GRANT|BUDGET|TICKET|LOCK|UNCLAIMED)\s*$/m)?.[1];
  if (tag === "LAYOUT") return new LabError("LAB_LAYOUT");
  if (tag === "INDEX") return new LabError("LAB_INDEX");
  if (tag === "GRANT") return new LabError("LAB_GRANT");
  if (tag === "BUDGET") return new LabError("LAB_BUDGET");
  if (tag === "LOCK") return new LabError("LAB_LOCK");
  if (tag === "TICKET" || tag === "UNCLAIMED") return new LabError("LAB_TICKET");
  return new LabError(tag ? "LAB_ACL" : "LAB_READ");
}

// Chỉ phân tích dữ liệu. Kết quả hàm này không cấp quyền chạy.
export function parseLocalApproval(value: unknown, actor: string, now: number) {
  const result = approval.safeParse(value);
  if (!result.success || result.data.subjectId !== actor || !Number.isSafeInteger(now) ||
      now < Date.parse(result.data.grantFrom) || now >= Date.parse(result.data.grantUntil)) return null;
  return result.data;
}

// Lệnh cố định. Không nhận đường dẫn, SID, quyền hay mã PowerShell từ caller.
// Kiểm tra chủ sở hữu, toàn bộ DACL và thử mở ghi không cắt file. Chỉ vé
// có DELETE. DeleteOnClose + share None phân xử cả các tiến trình chạy đua.
const inspect = String.raw`
$ErrorActionPreference = 'Stop'
$me = [Security.Principal.WindowsIdentity]::GetCurrent()
$admin = [Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
if ([Security.Principal.WindowsPrincipal]::new($me).IsInRole($admin)) { throw 'ELEVATED' }
$parent = [Environment]::GetFolderPath('CommonApplicationData')
$root = [IO.Path]::Combine($parent,'VNPT-N52')
if ([IO.File]::GetAttributes($parent) -band [IO.FileAttributes]::ReparsePoint) { throw 'PARENT' }
function Assert-LabAcl($path,$kind) {
  if ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint) { throw 'LINK' }
  $acl = if ($kind -eq 'dir') { [IO.Directory]::GetAccessControl($path) } else { [IO.File]::GetAccessControl($path) }
  if (!$acl.AreAccessRulesProtected -or $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $admin.Value) { throw 'OWNER' }
  $expected = @{}
  $expected[$admin.Value] = 'FullControl'
  $expected['S-1-5-18'] = 'FullControl'
  $expected[$me.User.Value] = if ($kind -eq 'ticket') { 'ReadAndExecute,Delete,Synchronize' } else { 'ReadAndExecute,Synchronize' }
  foreach ($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])) {
    $id = $rule.IdentityReference.Value
    if (!$expected.ContainsKey($id) -or $rule.AccessControlType -ne 'Allow' -or
        $rule.InheritanceFlags -ne 'None' -or $rule.PropagationFlags -ne 'None' -or
        $rule.FileSystemRights -ne [Security.AccessControl.FileSystemRights]$expected[$id]) { throw 'ACL' }
    $expected.Remove($id)
  }
  if ($expected.Count -ne 0) { throw 'MISSING_ACL' }
  if ($kind -ne 'dir') {
    if ([IO.FileInfo]::new($path).Length -gt 2048) { throw 'SIZE' }
    try {
      $probe = [IO.File]::Open($path,[IO.FileMode]::Open,[IO.FileAccess]::Write,[IO.FileShare]::None)
      $probe.Dispose()
      throw 'WRITABLE'
    } catch [UnauthorizedAccessException] {}
  }
}
function Assert-LabEntries($path, $expected, $directories) {
  $entries = [IO.DirectoryInfo]::new($path).GetFileSystemInfos()
  if ($entries.Length -ne $expected.Length) { throw 'LAYOUT' }
  foreach ($entry in $entries) {
    if ($expected -cnotcontains $entry.Name -or
        ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        [bool]($entry.Attributes -band [IO.FileAttributes]::Directory) -ne $directories) { throw 'LAYOUT' }
  }
}
Assert-LabAcl $root dir
# Không mở kho lưu. Chỉ chấp nhận một dãy liên tục và một thư mục hiện hành.
$n = [IO.Directory]::GetFileSystemEntries($root).Length
if ($n -lt 3 -or $n -gt 9999) { throw 'LAYOUT' }
$names = @(for ($i=1; $i -lt $n; $i++) { 'archive-' + $i }) + @('scope-' + $n)
Assert-LabEntries $root $names $true
$dir = [IO.Path]::Combine($root,'scope-' + $n)
Assert-LabAcl $dir dir
if ($action -eq 'current') { Assert-LabEntries $dir @('approval.json','current') $false }
else { Assert-LabEntries $dir @('approval.json','current','ticket') $false }
$file = [IO.Path]::Combine($dir,'approval.json')
$pointer = [IO.Path]::Combine($dir,'current')
$ticket = [IO.Path]::Combine($dir,'ticket')
Assert-LabAcl $file file
Assert-LabAcl $pointer file
$sha = [Security.Cryptography.SHA256]::Create()
$hash = $sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($me.User.Value))
$actor = 'win-' + [BitConverter]::ToString($hash).Replace('-','').ToLowerInvariant()
$utf8 = [Text.UTF8Encoding]::new($false,$true)
function Open-Locked($path, [IO.FileOptions]$options) {
  try { [IO.FileStream]::new($path,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::None,4096,$options) }
  catch { throw 'LOCK' }
}
# Khóa bản duyệt xuyên suốt, kể cả khi chuyển từ đọc vé sang DeleteOnClose.
$record = Open-Locked $file ([IO.FileOptions]::None)
try {
  $line = [IO.StreamReader]::new($record,$utf8,$false,4096,$true).ReadToEnd()
  $digest = [BitConverter]::ToString($sha.ComputeHash($utf8.GetBytes($line))).Replace('-','').ToLowerInvariant()
  if ($utf8.GetString([IO.File]::ReadAllBytes($pointer)) -cne ([string]$n + ':' + $digest)) { throw 'INDEX' }
  $data = $line | ConvertFrom-Json
  if ($data.scopeRevision -cne [string]$n) { throw 'INDEX' }
  if ($action -ne 'current') {
    Assert-LabAcl $ticket ticket
    $stream = Open-Locked $ticket ([IO.FileOptions]::None)
    try {
      $id = [IO.StreamReader]::new($stream,$utf8,$false).ReadToEnd()
      if ($id -cne $data.ticket) { throw 'TICKET' }
    } finally { $stream.Dispose() }
    if ($action -eq 'claim') {
      if ([Console]::ReadLine() -cne $digest) { throw 'INDEX' }
      if ($data.subjectId -cne $actor) { throw 'GRANT' }
      $format = "yyyy-MM-dd'T'HH:mm:ss.fff'Z'"
      $utc = [Globalization.DateTimeStyles]::AssumeUniversal -bor [Globalization.DateTimeStyles]::AdjustToUniversal
      $from = [DateTime]::ParseExact($data.grantFrom,$format,[Globalization.CultureInfo]::InvariantCulture,$utc)
      $until = [DateTime]::ParseExact($data.grantUntil,$format,[Globalization.CultureInfo]::InvariantCulture,$utc)
      $now = [DateTime]::UtcNow
      if ($now -lt $from -or $now -ge $until) { throw 'GRANT' }
      if ($now.AddSeconds(120) -gt $until) { throw 'BUDGET' }
      $claim = Open-Locked $ticket ([IO.FileOptions]::DeleteOnClose)
      $claim.Dispose()
    }
  }
  if ($action -ne 'check' -and [IO.File]::Exists($ticket)) { throw 'UNCLAIMED' }
  [Console]::WriteLine($actor)
  [Console]::WriteLine($line)
} finally { $record.Dispose(); $sha.Dispose() }
`;

async function read(action: "check" | "claim" | "current", pinned?: string) {
  if (process.platform !== "win32" || (action === "claim" && !pinned)) throw new LabError("LAB_READ");
  const task = promisify(execFile)(
    "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", "$action = '" + action + "'\n" + inspect],
    { timeout: 4000, windowsHide: true, maxBuffer: 4096 },
  );
  // Only the digest of the validated plan input crosses stdin, never argv.
  if (action === "claim") task.child.stdin?.on("error", () => task.child.kill()).end(pinned + "\n");
  const { stdout } = await task.catch(e => { throw readerError(e); });
  const [actor, line, ...tail] = stdout.trimEnd().split(/\r?\n/);
  if (!line || tail.length) throw new LabError("LAB_APPROVAL");
  const digest = createHash("sha256").update(line).digest("hex");
  if (pinned && digest !== pinned) throw new LabError("LAB_INDEX");
  let value: unknown;
  try { value = JSON.parse(line); } catch { throw new LabError("LAB_APPROVAL"); }
  const parsed = approval.safeParse(value);
  if (!parsed.success || parsed.data.subjectId !== actor) throw new LabError("LAB_APPROVAL");
  const now = Date.now();
  const record = parseLocalApproval(parsed.data, actor, now);
  if (!record) throw new LabError("LAB_GRANT");
  if (action === "check" && Date.parse(record.grantUntil) - now < 120_000) throw new LabError("LAB_BUDGET");
  return { record, digest };
}

export async function openLocalApproval() {
  const { record: first, digest } = await read("check");
  const reference = Object.freeze({ ...fixed, scopeRevision: first.scopeRevision });
  const { ticket, subjectId, validFrom, expiresAt, grantFrom, grantUntil } = first;
  const { projectId, targetId, targetRevision } = reference;
  const target = { projectId, targetId, targetRevision, baseUrl: localLab.origin };
  const scope = { ...reference, baseUrl: target.baseUrl, validFrom, expiresAt,
    status: first.status, routes: [{ method: first.method, path: first.path }] as const };
  const limits = localLab.limits;
  let claimed = false;
  let fresh = false;
  const source: TrustedApprovalSource = {
    async readCurrent(key) {
      fresh = false;
      if (!isDeepStrictEqual(reference, key)) return { status: "INVALID_REFERENCE" };
      await read(claimed ? "current" : "check", digest);
      fresh = true;
      return { status: "FOUND", target, scope };
    },
  };
  const context: RuntimeContext = {
    policy: { executionId: randomUUID(), runId: ticket, scope, subjectId, limits },
    source, now: Date.now, monotonic: () => performance.now(),
    readSubjectGrant() {
      if (!fresh) return null;
      fresh = false;
      return { ...reference, subjectId, limits, validFrom: grantFrom, expiresAt: grantUntil };
    },
  };
  const result = await createExecutionPlan({
    scopeReference: reference, environment: { values: [] },
    collection: { info: { name: "Approved probe" }, item: [{
      name: "Probe", request: { method: first.method, url: "{{url}}" + first.path },
    }] },
  }, context);
  if (!result.valid) throw new LabError("LAB_PLAN");
  let attempted = false;
  return {
    plan: result.plan, context,
    async claim() {
      if (attempted) throw new LabError("LAB_TICKET");
      attempted = true;
      await read("check", digest);
      await read("claim", digest);
      claimed = true;
    },
  };
}
