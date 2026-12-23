import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { parseLocalApproval } from "../../src/services/local-approval.js";
import { createExecutionPlan, isRouteOnlyPlan } from "../../src/services/execution-plan.js";
import { createRuntimeChecks, type RuntimeContext } from "../../src/services/runtime-authorization.js";
import { localLab } from "../../src/isolation/lab-profile.js";
import { withWindowsFixture } from "../fixtures/lab-windows.js";

// Windows riêng, không vào test:all. JSON tổng hợp hết hạn từ năm 2000.
// Chỉ kiểm tra thao tác tệp trên dữ liệu tổng hợp ở thư mục tạm, không dùng ProgramData.
const fixture = String.raw`
using System;
using System.IO;
using System.Security.Principal;
using System.Security.AccessControl;
internal static class Fixture
{
    static readonly SecurityIdentifier Actor = new SecurityIdentifier("S-1-5-21-1-2-3-1001");
    static readonly DateTime Start = new DateTime(2000, 12, 31, 23, 59, 45, 123, DateTimeKind.Utc);
    static readonly Guid Id = new Guid("00000000-0000-4000-8000-000000000001");

    static int Main(string[] args)
    {
        if (new WindowsPrincipal(WindowsIdentity.GetCurrent()).IsInRole(WindowsBuiltInRole.Administrator))
            return 2;
        if (args.Length == 0)
        {
            Verify(LabOwner.Permissions<DirectorySecurity>(Actor, false), Actor, false);
            Verify(LabOwner.Permissions<FileSecurity>(Actor, false), Actor, false);
            Verify(LabOwner.Permissions<FileSecurity>(Actor, true), Actor, true);
            string json = LabOwner.Record(Actor, Id, Start, 3);
            Console.WriteLine(LabOwner.Pointer(3, json));
            Console.Write(json);
        }
        else if (args[0] == "expiry") Expiry();
        else if (args[0] == "binding") Binding();
        else if (args[0] == "entries") Entries(args[1]);
        else if (args[0] == "archive") Archive(args[1]);
        else return 3;
        return 0;
    }

    static void Denied(Action check)
    {
        try { check(); }
        catch (InvalidDataException) { return; }
        throw new Exception("EXPECTED_DENIAL");
    }

    static void Expiry()
    {
        string old = LabOwner.Record(Actor, Id, Start);
        foreach (int ms in new[] { -1, 0, 120000, 719999, 720000, 899999 })
            Denied(() => LabOwner.ValidateExpired(Actor, old, Id.ToString(), Start.AddMilliseconds(ms)));
        Denied(() => LabOwner.ValidateExpired(Actor, old, Id.ToString(), Start.AddDays(1).ToLocalTime()));
        if (LabOwner.ValidateExpired(Actor, old, Id.ToString(), Start.AddMinutes(15)) != Id)
            throw new InvalidDataException();
        foreach (int n in new[] { 2, 3, 4 })
        {
            string json = LabOwner.Record(Actor, Id, Start, n);
            var end = Start.AddMinutes(n == 2 ? 15 : 30);
            Denied(() => LabOwner.ValidateExpired(Actor, json, Id.ToString(), end.AddMilliseconds(-1), n));
            Denied(() => LabOwner.ValidateExpired(Actor, json, Id.ToString(), end.AddHours(1), n + 1));
            if (LabOwner.ValidateExpired(Actor, json, Id.ToString(), end, n) != Id) throw new InvalidDataException();
        }
    }

    static void Binding()
    {
        string old = LabOwner.Record(Actor, Id, Start);
        var now = Start.AddDays(1);
        foreach (var bad in new[] { "", old + " ", new string('x', 2049),
            LabOwner.Record(Actor, Id, Start, 2), old.Replace("APPROVED", "REVOKED"),
            old.Replace("GET", "POST"), old.Replace("/health", "/other"),
            old.Replace("10000", "10001"), old.Replace("25000", "25001"),
            old.Replace("00:11:45", "00:11:46"), old.Replace("validFrom", "expiresAt"),
            old.Replace("targetRevision\":\"1", "targetRevision\":\"2"),
            old.Replace("maxRequests\":1", "maxRequests\":2") })
            Denied(() => LabOwner.ValidateExpired(Actor, bad, Id.ToString(), now));
        foreach (var marker in new[] { "", Id.ToString() + "\n", Guid.Empty.ToString(), Guid.NewGuid().ToString() })
            Denied(() => LabOwner.ValidateExpired(Actor, old, marker, now));
        Denied(() => LabOwner.ValidateExpired(new SecurityIdentifier("S-1-5-18"), old, Id.ToString(), now));
    }

    static void Entries(string root)
    {
        Action check = () => LabOwner.RequireEntries(root, "approval.json", "ticket");
        string approval = Path.Combine(root, "approval.json");
        string ticket = Path.Combine(root, "ticket");
        File.WriteAllText(approval, "fake");
        Denied(check);
        File.WriteAllText(ticket, "fake");
        check();
        foreach (string name in new[] { "revoked.json", "archive-1", "scope-2", "VNPT-N52.pending-test" })
        {
            string other = Path.Combine(root, name);
            File.WriteAllText(other, "fake");
            Denied(check);
            File.Delete(other);
        }
        File.Move(approval, Path.Combine(root, "revoked.json"));
        Denied(check);
        File.WriteAllText(ticket, new string('x', 2049));
        using (var held = LabOwner.LockRecord(ticket))
        {
            Denied(() => LabOwner.ReadLocked(held));
            try { using (LabOwner.LockRecord(ticket)) {} }
            catch (IOException) { return; }
            throw new Exception("EXPECTED_EXCLUSIVE_LOCK");
        }
    }

    static void Archive(string root)
    {
        Verify(LabOwner.PrivatePermissions<DirectorySecurity>(), null, false);
        Verify(LabOwner.PrivatePermissions<FileSecurity>(), null, false);
        Directory.CreateDirectory(Path.Combine(root, "archive-1"));
        Denied(() => LabOwner.Revision(root));
        foreach (int n in new[] { 2, 3 })
        {
            string active = Path.Combine(root, "scope-" + n);
            string archive = Path.Combine(root, "archive-" + n);
            Directory.CreateDirectory(active);
            if (LabOwner.Revision(root) != n) throw new InvalidDataException();
            string extra = Path.Combine(root, "pending");
            Directory.CreateDirectory(extra);
            Denied(() => LabOwner.Revision(root));
            Directory.Delete(extra);
            Move(active, archive, n);
            Denied(() => LabOwner.Revision(root));
        }
        Directory.CreateDirectory(Path.Combine(root, "scope-2"));
        Denied(() => LabOwner.Revision(root));
        Directory.Delete(Path.Combine(root, "scope-2"));
        Directory.CreateDirectory(Path.Combine(root, "scope-4"));
        if (LabOwner.Revision(root) != 4) throw new InvalidDataException();
    }

    static void Move(string root, string archive, int n)
    {
        var user = WindowsIdentity.GetCurrent().User;
        var privateAcl = new FileSecurity();
        privateAcl.SetOwner(user);
        privateAcl.SetAccessRuleProtection(true, false);
        privateAcl.AddAccessRule(new FileSystemAccessRule(user, FileSystemRights.FullControl, AccessControlType.Allow));
        var dir = new DirectorySecurity();
        dir.SetOwner(user);
        dir.SetAccessRuleProtection(true, false);
        dir.AddAccessRule(new FileSystemAccessRule(user, FileSystemRights.FullControl, AccessControlType.Allow));
        Directory.SetAccessControl(root, dir);
        var active = Directory.GetAccessControl(root);
        active.AddAccessRule(new FileSystemAccessRule(Actor, FileSystemRights.ReadAndExecute, AccessControlType.Allow));
        Directory.SetAccessControl(root, active);
        var names = n == 2 ? new[] { "approval.json", "ticket" } : new[] { "approval.json", "ticket", "current" };
        foreach (string name in names)
        {
            string path = Path.Combine(root, name);
            var acl = new FileSecurity();
            acl.SetOwner(user);
            acl.SetAccessRuleProtection(true, false);
            acl.AddAccessRule(new FileSystemAccessRule(user, FileSystemRights.FullControl, AccessControlType.Allow));
            var rights = FileSystemRights.ReadAndExecute;
            if (name == "ticket") rights |= FileSystemRights.Delete;
            acl.AddAccessRule(new FileSystemAccessRule(Actor, rights, AccessControlType.Allow));
            using (var file = new FileStream(path, FileMode.CreateNew, FileSystemRights.Write,
                FileShare.None, 4096, FileOptions.WriteThrough, acl))
            {
                byte[] data = System.Text.Encoding.UTF8.GetBytes("fake");
                file.Write(data, 0, data.Length);
            }
            using (var held = LabOwner.LockRecord(path))
            {
                LabOwner.CheckAcl(path, acl);
                bool rejected = false;
                try { LabOwner.CheckAcl(path, privateAcl, true); }
                catch (UnauthorizedAccessException) { rejected = true; }
                if (!rejected) throw new InvalidDataException();
                if (LabOwner.ReadLocked(held) != "fake") throw new InvalidDataException();
                LabOwner.Seal(held, Actor);
            }
        }
        LabOwner.MoveSealed(root, archive, n, Actor, dir, privateAcl);
        if (Directory.Exists(root)) throw new InvalidDataException();
        foreach (string name in names)
            if (File.ReadAllText(Path.Combine(archive, name)) != "fake") throw new InvalidDataException();
    }

    static void Verify(FileSystemSecurity acl, SecurityIdentifier actor, bool ticket)
    {
        var sid = typeof(SecurityIdentifier);
        var rules = acl.GetAccessRules(true, true, sid);
        if (rules.Count != (actor == null ? 2 : 3) || !acl.AreAccessRulesProtected ||
            acl.GetOwner(sid).Value != "S-1-5-32-544") throw new InvalidDataException();
        int seen = 0;
        foreach (FileSystemAccessRule rule in rules)
        {
            string id = rule.IdentityReference.Value;
            if (rule.AccessControlType != AccessControlType.Allow || rule.IsInherited ||
                rule.InheritanceFlags != InheritanceFlags.None || rule.PropagationFlags != PropagationFlags.None)
                throw new InvalidDataException();
            var rights = FileSystemRights.FullControl;
            if (actor != null && id == actor.Value)
            {
                seen |= 1;
                rights = FileSystemRights.ReadAndExecute | FileSystemRights.Synchronize;
                if (ticket) rights |= FileSystemRights.Delete;
            }
            else if (id == "S-1-5-18") seen |= 2;
            else if (id == "S-1-5-32-544") seen |= 4;
            if (rule.FileSystemRights != rights) throw new InvalidDataException();
        }
        if (seen != (actor == null ? 6 : 7)) throw new InvalidDataException();
    }
}
`;

const framework = "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319";
let dir: string;
let owner: string;
let check: string;
let json: string;
function run(exe: string, args: string[]) {
  return spawnSync(exe, args, { encoding: "utf8", windowsHide: true, timeout: 15000, maxBuffer: 16384 });
}
before(() => {
  assert(process.platform === "win32");
  dir = mkdtempSync(join(tmpdir(), "n52-owner-check-"));
  const harness = join(dir, "Fixture.cs");
  check = join(dir, "Check.exe");
  owner = join(dir, "LabOwner.exe");
  writeFileSync(harness, fixture, { flag: "wx" });
  const args = ["/nologo", "/noconfig", "/warnaserror+", "/r:" + join(framework, "System.dll"),
    "/r:" + join(framework, "System.Web.Extensions.dll")];
  const source = resolve("tools/approve-local-lab.cs");
  const csc = join(framework, "csc.exe");
  assert.equal(run(csc, [...args, "/out:" + owner, source]).status, 0, "Biên dịch LabOwner");
  assert.equal(run(csc, [...args, "/out:" + check, "/main:Fixture", source, harness]).status, 0,
    "Biên dịch kiểm tra hợp đồng");
  const probe = run(check, []);
  assert.equal(probe.status, 0, "Cần tài khoản Windows thường và ACL đúng");
  const [pointer, line] = probe.stdout.split(/\r?\n/);
  json = line;
  assert(pointer === "3:" + createHash("sha256").update(json).digest("hex"));
});
after(() => {
  if (!dir) return;
  for (const folder of ["entries", "archive"]) {
    const root = join(dir, folder);
    const paths = folder === "entries" ? [root] : [
      ...["archive-1", "archive-2", "archive-3", "scope-2", "scope-3", "scope-4", "pending"].map(n => join(root, n)), root,
    ];
    for (const path of paths) {
      if (!existsSync(path)) continue;
      for (const name of ["approval.json", "ticket", "current", "revoked.json", "scope-2", "VNPT-N52.pending-test"]) {
        if (existsSync(join(path, name))) unlinkSync(join(path, name));
      }
      rmdirSync(path);
    }
  }
  for (const name of ["Fixture.cs", "Check.exe", "LabOwner.exe"]) {
    const file = join(dir, name);
    if (existsSync(file)) unlinkSync(file);
  }
  rmdirSync(dir);
});

test("TC-LO-01 · ba DACL và bản ghi .NET tương thích bộ đọc Engine", () => {
  const data = JSON.parse(json);
  const actor = "win-" + createHash("sha256").update("S-1-5-21-1-2-3-1001").digest("hex");
  const start = Date.UTC(2000, 11, 31, 23, 59, 45, 123);
  assert(Buffer.byteLength(json) <= 2048);
  assert(!json.includes("S-1-5-"));
  assert.equal(data.scopeRevision, "3");
  assert.equal(data.targetRevision, "1");
  assert(!parseLocalApproval({ ...data, scopeRevision: "1" }, actor, start + 120000));
  assert(!parseLocalApproval(data, actor, start + 119999));
  assert(parseLocalApproval(data, actor, start + 120000));
  assert(parseLocalApproval(data, actor, start + 1_619_999));
  assert(!parseLocalApproval(data, actor, start + 1_620_000));
  assert(!parseLocalApproval(data, "wrong", start + 120000));
});

test("TC-LO-02 · token thường không thể cấp, renew hoặc thu hồi", () => {
  for (const action of ["issue", "renew", "revoke"]) {
    const result = run(owner, [action]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr.trim(), "OWNER_ADMIN_REQUIRED");
  }
});

test("TC-LO-03 · không cấp mặc định, không nhận đích, thời gian hay thao tác ghi đè", () => {
  for (const args of [[], ["issue", "other"], ["issue", "--time"], ["reset"], ["revoke", "--force"],
    ["renew", "--force"], ["renew", "2"], ["renew", "--time"]]) {
    const result = run(owner, args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert(result.stderr.startsWith("USAGE:"));
  }
});

test("TC-LO-04 · chỉ renew khi cả Grant và Scope đã hết hạn theo UTC", () => {
  assert.equal(run(check, ["expiry"]).status, 0);
});

test("TC-LO-05 · từ chối sai vé, chủ thể, thời hạn, quyền hoặc revision", () => {
  assert.equal(run(check, ["binding"]).status, 0);
});

test("TC-LO-06 · chặn vé mất, thu hồi, trạng thái dở dang, dữ liệu quá lớn và tranh chấp", () => {
  const path = join(dir, "entries");
  mkdirSync(path);
  assert.equal(run(check, ["entries", path]).status, 0);
});

test("TC-LO-07 · lưu R2, R3, gỡ quyền đọc và DELETE, chặn rollback và trạng thái dở", () => {
  const path = join(dir, "archive");
  mkdirSync(path);
  const probe = run(check, ["archive", path]);
  const category = probe.stderr?.match(/System\.\w+Exception|System\.IO\.\w+Exception/);
  const at = probe.stderr?.match(/LabOwner\.\w+/g);
  assert.equal(probe.status, 0, [category?.[0], ...(at ?? [])].join(" "));
});

test("TC-LO-08 · PowerShell từ chối sai owner, ACL ghi và vé sai, claim lỗi giữ vé", async () => {
  await withWindowsFixture(json, async ({ read, setAcl, hasTicket, mismatchTicket, changeIndex }) => {
    await assert.rejects(read("check", "admin"), { message: "OWNER" });
    await setAcl("writable");
    await assert.rejects(read("check"), { message: "ACL" });
    await setAcl("normal");
    assert(await read("check"));
    assert(hasTicket());
    await assert.rejects(read("current"), { message: "LAYOUT" });
    await assert.rejects(read("claim", "fixture", "short"), { message: "BUDGET" });
    await assert.rejects(read("claim", "fixture", "changed"), { message: "INDEX" });
    await assert.rejects(read("claim", "fixture", "wrongActor"), { message: "GRANT" });
    assert(hasTicket());
    await changeIndex(true);
    await assert.rejects(read("claim"), { message: "INDEX" });
    assert(hasTicket());
    await changeIndex(false);
    await mismatchTicket();
    await assert.rejects(read("check"), { message: "TICKET" });
    assert(hasTicket());
    await assert.rejects(read("claim"), { message: "TICKET" });
    assert(hasTicket());
  });
});

test("TC-LO-09 · hai tiến trình tranh vé, chỉ một claim, chặn dùng lại", async () => {
  await withWindowsFixture(json, async ({ read, hasTicket }) => {
    const attempts = await Promise.allSettled([read("claim", "fixture", "boundary"), read("claim", "fixture", "boundary")]);
    assert.equal(attempts.filter(a => a.status === "fulfilled" && a.value).length, 1);
    assert(!hasTicket());
    await assert.rejects(read("claim"), { message: "LAYOUT" });
    assert(await read("current"));
  });
});

async function reviewFixture(change: "revoke" | "expire") {
  await withWindowsFixture(json, async ({ read, hasTicket, revoke }) => {
    assert(await read("check"));
    const data = JSON.parse(json);
    let now = Date.parse(data.grantFrom) + 60000;
    const record = parseLocalApproval(data, data.subjectId, now);
    assert(record);
    const { projectId, targetId, targetRevision, scopeId, scopeRevision, subjectId, validFrom, expiresAt } = record;
    const scopeReference = { projectId, targetId, targetRevision, scopeId, scopeRevision };
    const target = { projectId, targetId, targetRevision, baseUrl: record.origin };
    const scope = { ...scopeReference, baseUrl: record.origin, validFrom, expiresAt, status: record.status,
      routes: [{ method: record.method, path: record.path }] as const };
    let claimed = false;
    let fresh = false;
    const limits = localLab.limits;
    const context: RuntimeContext = {
      policy: { executionId: randomUUID(), runId: record.ticket, subjectId, scope, limits },
      now: () => now, monotonic: () => performance.now(),
      source: { async readCurrent(key) {
        fresh = false;
        assert.deepEqual(key, scopeReference);
        assert(await read(claimed ? "current" : "check"));
        fresh = true;
        return { status: "FOUND", target, scope };
      } },
      readSubjectGrant: () => {
        if (!fresh) return null;
        fresh = false;
        return { ...scopeReference, subjectId, limits, validFrom: record.grantFrom, expiresAt: record.grantUntil };
      },
    };
    const result = await createExecutionPlan({ scopeReference, environment: { values: [] },
      collection: { info: { name: "Fixture" }, item: [
        { name: "Probe", request: { method: record.method, url: "{{url}}" + record.path } },
      ] } }, context);
    assert(result.valid && isRouteOnlyPlan(result.plan) && hasTicket());
    assert.deepEqual(result.plan.requests, [{ index: 0, method: "GET", origin: localLab.origin, path: "/health", query: "" }]);
    claimed = await read("claim");
    assert(claimed && !hasTicket());
    const checks = createRuntimeChecks(result.plan, context, new AbortController().signal);
    assert(await checks.review(null));
    assert(checks.begin());
    if (change === "revoke") {
      await revoke();
      await assert.rejects(read("current"), { message: "LAYOUT" });
      assert.equal(await checks.review(0), false);
    } else {
      assert(await checks.review(0));
      now = Date.parse(record.grantUntil);
      assert(checks.remaining() <= 0 && checks.remainingExecution() <= 0);
      assert(!parseLocalApproval(data, record.subjectId, now));
    }
  });
}

test("TC-LO-10 · check → plan → claim → quyền hiện hành và thu hồi trước VERIFY", async () => {
  await reviewFixture("revoke");
});

test("TC-LO-11 · đối chiếu quyền lúc kích hoạt và VERIFY, từ chối tại hạn Grant", async () => {
  await reviewFixture("expire");
});
