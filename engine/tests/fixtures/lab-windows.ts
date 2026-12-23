import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseLocalApproval } from "../../src/services/local-approval.js";

// Windows PowerShell thực, tài khoản thường. Không gọi CLI, không dùng ProgramData.
// Bản ghi từ Fixture.cs mang SID tổng hợp và đã hết hạn từ năm 2001.
const shell = "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe";
const guard = String.raw`
$ErrorActionPreference = 'Stop'
$user = [Security.Principal.WindowsIdentity]::GetCurrent()
if ([Security.Principal.WindowsPrincipal]::new($user).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw 'ELEVATED'
}
$base = [IO.DirectoryInfo]::new([Environment]::CurrentDirectory)
if ($base.Name -cnotmatch '^n52-win-[A-Za-z0-9]{6}$' -or
    $base.Parent.FullName -ne [IO.Path]::GetTempPath().TrimEnd('\') -or
    ($base.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'TEMP_REQUIRED' }
`;

// Bản kiểm thử thay đường dẫn, chủ sở hữu, SID tổng hợp và đồng hồ. Cả ba nhánh
// check/claim/current, kiểm tra ACE, thử mở ghi và FileStream lấy từ cùng nguồn.
function reader(owner: "admin" | "fixture") {
  const source = readFileSync("src/services/local-approval.ts", "utf8");
  const script = /const inspect = String\.raw\x60([^\x60]+)\x60;/.exec(source)?.[1];
  assert(script);
  const parent = "$parent = [Environment]::GetFolderPath('CommonApplicationData')";
  const expectedOwner = "GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $admin.Value";
  assert(script.includes(parent) && script.includes(expectedOwner));
  const local = script.replace(parent, "$parent = $base.FullName");
  assert(!local.includes("CommonApplicationData") && !local.includes("$env:"));
  return owner === "admin" ? local : local.replace(expectedOwner,
    "GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $me.User.Value");
}

const permissions = String.raw`
$root = [IO.Path]::Combine($base.FullName, 'VNPT-N52')
$dir = [IO.Path]::Combine($root, 'scope-3')
$archive = [IO.Path]::Combine($root, 'archive-1')
$archive2 = [IO.Path]::Combine($root, 'archive-2')
foreach ($path in @($root, $archive, $archive2, $dir, [IO.Path]::Combine($dir,'current'), [IO.Path]::Combine($dir,'approval.json'),
    [IO.Path]::Combine($dir,'ticket'), [IO.Path]::Combine($dir,'revoked.json'))) {
  if (![IO.File]::Exists($path) -and ![IO.Directory]::Exists($path)) { continue }
  if ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint) { throw 'LINK' }
  $folder = [IO.Directory]::Exists($path)
  $acl = if ($folder) { [Security.AccessControl.DirectorySecurity]::new() } else { [Security.AccessControl.FileSecurity]::new() }
  $acl.SetAccessRuleProtection($true,$false)
  foreach ($id in @('S-1-5-32-544','S-1-5-18')) {
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
      [Security.Principal.SecurityIdentifier]::new($id),'FullControl','Allow'))
  }
  $rights = [Security.AccessControl.FileSystemRights]::ReadAndExecute
  if ([IO.Path]::GetFileName($path) -eq 'ticket') { $rights = $rights -bor [Security.AccessControl.FileSystemRights]::Delete }
  if ($mode -eq 'restore' -or ($mode -eq 'writable' -and !$folder)) { $rights = [Security.AccessControl.FileSystemRights]::FullControl }
  if ($mode -eq 'restore' -or ($path -ne $archive -and $path -ne $archive2)) {
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($user.User,$rights,'Allow'))
  }
  if ($folder) { [IO.Directory]::SetAccessControl($path,$acl) } else { [IO.File]::SetAccessControl($path,$acl) }
}
`;

type Action = "check" | "claim" | "current";
export async function withWindowsFixture(json: string, exercise: (fixture: {
  read(action: Action, owner?: "admin" | "fixture", mode?: "boundary" | "short" | "changed" | "wrongActor"): Promise<boolean>;
  changeIndex(invalid: boolean): Promise<void>;
  hasTicket(): boolean;
  mismatchTicket(): Promise<void>;
  setAcl(mode: "normal" | "writable"): Promise<void>;
  revoke(): Promise<void>;
}) => Promise<void>) {
  const data = JSON.parse(json);
  assert.equal(data.validFrom, "2000-12-31T23:59:45.123Z");
  const actor = "win-" + createHash("sha256").update("S-1-5-21-1-2-3-1001").digest("hex");
  const now = Date.parse(data.validFrom) + 180000;
  assert(parseLocalApproval(data, actor, now) && !parseLocalApproval(data, actor, Date.now()));
  const base = mkdtempSync(join(tmpdir(), "n52-win-"));
  const root = join(base, "VNPT-N52");
  const dir = join(root, "scope-3");
  const archive2 = join(root, "archive-2");
  const index = join(dir, "current");
  const digest = createHash("sha256").update(json).digest("hex");
  const archive = join(root, "archive-1");
  const ticket = join(dir, "ticket");
  const approval = join(dir, "approval.json");

  async function invoke(command: string, pin?: string) {
    try {
      const task = promisify(execFile)(shell,
        ["-NoProfile", "-NonInteractive", "-Command", guard + command],
        { cwd: base, timeout: 4000, windowsHide: true, maxBuffer: 4096 });
      if (pin) task.child.stdin?.on("error", () => task.child.kill()).end(pin + "\n");
      return (await task).stdout;
    } catch (e) {
      // Không in argv, stdout, stderr hoặc dấu nhận dạng của Windows.
      const stderr = (e as { stderr?: string }).stderr ?? "";
      const code = stderr.match(/^(OWNER|ACL|LAYOUT|TICKET|INDEX|GRANT|BUDGET|LOCK|MISSING_ACL|TEMP_REQUIRED|ELEVATED)\s*$/m)?.[1];
      throw new Error(code ?? "WINDOWS_FIXTURE_FAILED");
    }
  }
  const acl = async (mode: "normal" | "writable" | "restore") => {
    await invoke("$mode = '" + mode + "'\n" + permissions);
  };
  let prepared = false;
  try {
    mkdirSync(root);
    mkdirSync(archive);
    mkdirSync(archive2);
    mkdirSync(dir);
    writeFileSync(index, "3:" + digest, { flag: "wx" });
    writeFileSync(approval, json, { flag: "wx" });
    writeFileSync(ticket, data.ticket, { flag: "wx" });
    prepared = true;
    await acl("normal");
    await exercise({
      async read(action, owner = "fixture", mode) {
        const instant = mode === "boundary" || mode === "short"
          ? Date.parse(data.grantUntil) - (mode === "short" ? 119999 : 120000) : now;
        const script = reader(owner)
          .replace("$now = [DateTime]::UtcNow", "$now = [DateTimeOffset]::Parse('" + new Date(instant).toISOString() + "').UtcDateTime")
          .replace("$data.subjectId -cne $actor", "$data.subjectId -cne '" + (mode === "wrongActor" ? "other" : actor) + "'");
        const out = await invoke("$action = '" + action + "'\n" + script,
          action === "claim" ? (mode === "changed" ? "0".repeat(64) : digest) : undefined);
        const [actual, line, ...tail] = out.trim().split(/\r?\n/);
        assert(/^win-[0-9a-f]{64}$/.test(actual) && line === json && !tail.length);
        // SID thật không được cấp quyền từ fixture, kể cả với đồng hồ kiểm thử.
        assert(!parseLocalApproval(JSON.parse(line), actual, now));
        return !!parseLocalApproval(JSON.parse(line), actor, now);
      },
      hasTicket: () => existsSync(ticket),
      async changeIndex(invalid) {
        await acl("restore");
        writeFileSync(index, (invalid ? "2:" : "3:") + digest, { flag: "r+" });
        await acl("normal");
      },
      async mismatchTicket() {
        await acl("restore");
        writeFileSync(ticket, "00000000-0000-4000-8000-000000000002", { flag: "r+" });
        await acl("normal");
      },
      setAcl: acl,
      async revoke() {
        await acl("restore");
        renameSync(approval, join(dir, "revoked.json"));
        await acl("normal");
      },
    });
  } finally {
    if (prepared) await acl("restore");
    for (const file of [ticket, approval, index, join(dir, "revoked.json")]) if (existsSync(file)) unlinkSync(file);
    for (const path of [dir, archive2, archive, root, base]) if (existsSync(path)) rmdirSync(path);
  }
}
