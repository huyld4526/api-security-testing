// Windows .NET Framework 4.x. Owner console only. Never called by Engine.
// Renew only from an existing expired, unused and unrevoked approval.
using System;
using System.Globalization;
using System.IO;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Web.Script.Serialization;

internal static class LabOwner
{
    static readonly SecurityIdentifier Admin = new SecurityIdentifier("S-1-5-32-544");
    static readonly SecurityIdentifier SystemAccount = new SecurityIdentifier("S-1-5-18");
    const string Image = "crapi/crapi-web@sha256:b27d246c646bd33898e7d1d2095b6e7576c0993a7b81a73aa7386929493d7151";
    const string Approval = "approval.json";
    const string Ticket = "ticket";
    const string Index = "current";
    const int MaxRevision = 9999;
    static string failure = "OWNER_PRECHECK_FAILED";
    const string Timestamp = "yyyy-MM-dd'T'HH:mm:ss.fff'Z'";
    const AccessControlSections Sections = AccessControlSections.Owner | AccessControlSections.Access;

    static string Utc(DateTime time)
    {
        return time.ToString(Timestamp, CultureInfo.InvariantCulture);
    }

    internal static string Record(SecurityIdentifier actor, Guid id, DateTime start, int revision = 1)
    {
        if (start.Kind != DateTimeKind.Utc || revision < 1 || revision > MaxRevision) throw new InvalidDataException();
        byte[] hash;
        using (var sha = SHA256.Create())
            hash = sha.ComputeHash(Encoding.ASCII.GetBytes(actor.Value));
        return new JavaScriptSerializer().Serialize(new {
            ticket = id.ToString("D"),
            subjectId = "win-" + BitConverter.ToString(hash).Replace("-", "").ToLowerInvariant(),
            projectId = "vnpt-n52-crapi-lab", targetId = "crapi-web-lab", targetRevision = "1",
            scopeId = "crapi-web-health", scopeRevision = revision.ToString(CultureInfo.InvariantCulture),
            origin = "http://crapi-web", method = "GET", path = "/health", transport = "unix",
            image = Image, status = "APPROVED", expectedStatus = 200,
            maxRequests = 1, requestTimeoutMs = 10000, executionTimeoutMs = 25000,
            validFrom = Utc(start), expiresAt = Utc(start.AddMinutes(revision <= 2 ? 15 : 30)),
            grantFrom = Utc(start.AddMinutes(2)), grantUntil = Utc(start.AddMinutes(revision <= 2 ? 12 : 27))
        });
    }

    internal static T PrivatePermissions<T>() where T : FileSystemSecurity, new()
    {
        var acl = new T();
        acl.SetAccessRuleProtection(true, false);
        acl.SetOwner(Admin);
        foreach (var principal in new[] { Admin, SystemAccount })
            acl.AddAccessRule(new FileSystemAccessRule(principal, FileSystemRights.FullControl, AccessControlType.Allow));
        return acl;
    }

    internal static T Permissions<T>(SecurityIdentifier actor, bool ticket) where T : FileSystemSecurity, new()
    {
        var acl = PrivatePermissions<T>();
        var rights = FileSystemRights.ReadAndExecute;
        if (ticket) rights |= FileSystemRights.Delete;
        acl.AddAccessRule(new FileSystemAccessRule(actor, rights, AccessControlType.Allow));
        return acl;
    }

    static void RequirePlain(string path, bool directory)
    {
        var attributes = File.GetAttributes(path);
        if ((attributes & FileAttributes.ReparsePoint) != 0 ||
            ((attributes & FileAttributes.Directory) != 0) != directory) throw new InvalidDataException();
    }

    internal static void CheckAcl(string path, FileSystemSecurity expected, bool sealedFile = false)
    {
        bool directory = expected is DirectorySecurity;
        RequirePlain(path, directory);
        FileSystemSecurity actual = directory ? (FileSystemSecurity)Directory.GetAccessControl(path, Sections)
                                              : File.GetAccessControl(path, Sections);
        if (!actual.AreAccessRulesProtected) throw new UnauthorizedAccessException();
        string descriptor = actual.GetSecurityDescriptorSddlForm(Sections);
        if (sealedFile)
        {
            // SetAccessControl can add SE_DACL_AUTO_INHERITED to a protected DACL.
            // Ignore only this bookkeeping bit on sealed entries. Compare every ACE.
            var raw = new RawSecurityDescriptor(actual.GetSecurityDescriptorBinaryForm(), 0);
            raw.SetFlags(raw.ControlFlags & ~ControlFlags.DiscretionaryAclAutoInherited);
            descriptor = raw.GetSddlForm(Sections);
        }
        if (descriptor != expected.GetSecurityDescriptorSddlForm(Sections))
            throw new UnauthorizedAccessException();
    }

    static void WriteNew(string path, string value, FileSecurity permissions)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(value);
        if (bytes.Length == 0 || bytes.Length > 2048) throw new InvalidDataException();
        using (var stream = new FileStream(path, FileMode.CreateNew, FileSystemRights.Write,
            FileShare.None, 4096, FileOptions.WriteThrough, permissions))
        {
            stream.Write(bytes, 0, bytes.Length);
            stream.Flush(true);
        }
        CheckAcl(path, permissions);
        if (File.ReadAllText(path, Encoding.UTF8) != value) throw new InvalidDataException();
    }

    // Accept only the exact entries written by the owner. Any extra
    // entry (including a revocation or unfinished transition) blocks renewal.
    internal static void RequireEntries(string directory, params string[] names)
    {
        RequirePlain(directory, true);
        string[] entries = Directory.GetFileSystemEntries(directory);
        if (entries.Length != names.Length) throw new InvalidDataException();
        foreach (string entry in entries)
            if (Array.IndexOf(names, Path.GetFileName(entry)) < 0) throw new InvalidDataException();
    }

    internal static Guid ValidateExpired(SecurityIdentifier actor, string json, string marker, DateTime now, int revision = 1)
    {
        Guid id;
        if (now.Kind != DateTimeKind.Utc || json.Length > 2048 ||
            !Guid.TryParseExact(marker, "D", out id) || id.ToString("D") != marker ||
            marker[14] != '4' || "89ab".IndexOf(marker[19]) < 0) throw new InvalidDataException();

        // Rebuild the complete canonical record, including all four UTC
        // values. No deserialization of untrusted type metadata or duplicate keys.
        const string field = "\"validFrom\":\"";
        int index = json.IndexOf(field, StringComparison.Ordinal);
        DateTime start;
        if (index < 0 || index + field.Length + 24 > json.Length ||
            !DateTime.TryParseExact(json.Substring(index + field.Length, 24), Timestamp,
                CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out start) ||
            json != Record(actor, id, start, revision) || now < start.AddMinutes(revision <= 2 ? 15 : 30)) throw new InvalidDataException();
        return id;
    }

    internal static FileStream LockRecord(string path)
    {
        RequirePlain(path, false);
        return new FileStream(path, FileMode.Open, FileSystemRights.Read | FileSystemRights.ChangePermissions,
            FileShare.None, 4096, FileOptions.None);
    }

    internal static string ReadLocked(FileStream file)
    {
        if (file.Length < 1 || file.Length > 2048) throw new InvalidDataException();
        using (var reader = new StreamReader(file, new UTF8Encoding(false, true), false, 4096, true))
            return reader.ReadToEnd();
    }

    internal static void Seal(FileStream stream, SecurityIdentifier actor)
    {
        var acl = stream.GetAccessControl();
        acl.RemoveAccessRuleAll(new FileSystemAccessRule(actor, FileSystemRights.ReadAndExecute, AccessControlType.Allow));
        stream.SetAccessControl(acl);
    }

    internal static string Pointer(int revision, string json)
    {
        using (var sha = SHA256.Create())
        {
            var digest = sha.ComputeHash(Encoding.UTF8.GetBytes(json));
            return revision.ToString(CultureInfo.InvariantCulture) + ":" +
                BitConverter.ToString(digest).Replace("-", "").ToLowerInvariant();
        }
    }

    // Exactly N-1 consecutive archives plus one live directory. No maximum-name
    // lookup, fallback to an archive, or recovery from a partial publication.
    internal static int Revision(string root)
    {
        RequirePlain(root, true);
        int n = Directory.GetFileSystemEntries(root).Length;
        if (n < 2 || n > MaxRevision) throw new InvalidDataException();
        RequireLayout(root, n, "scope-" + n);
        return n;
    }

    static void RequireLayout(string root, int n, string active)
    {
        var entries = new string[n];
        for (int i = 1; i < n; i++) entries[i - 1] = "archive-" + i;
        entries[n - 1] = active;
        RequireEntries(root, entries);
        foreach (string name in entries) RequirePlain(Path.Combine(root, name), true);
    }

    static string[] Files(int n)
    {
        return n <= 2 ? new[] { Approval, Ticket } : new[] { Approval, Ticket, Index };
    }

    static Guid ArchiveExpired(string root, SecurityIdentifier actor, DateTime now, int n)
    {
        var folderAcl = Permissions<DirectorySecurity>(actor, false);
        var fileAcl = Permissions<FileSecurity>(actor, false);
        var privateDir = PrivatePermissions<DirectorySecurity>();
        var privateFile = PrivatePermissions<FileSecurity>();
        CheckAcl(root, folderAcl);
        if (Revision(root) != n || n >= MaxRevision) throw new InvalidDataException();
        string dir = Path.Combine(root, "scope-" + n);
        string archive = Path.Combine(root, "archive-" + n);
        CheckAcl(dir, folderAcl);
        RequireEntries(dir, Files(n));
        string approval = Path.Combine(dir, Approval);
        string marker = Path.Combine(dir, Ticket);
        string pointer = Path.Combine(dir, Index);
        Guid oldId;
        failure = "OWNER_LOCK_FAILED";
        using (var record = LockRecord(approval))
        using (var ticket = LockRecord(marker))
        using (var index = n == 2 ? null : LockRecord(pointer))
        {
            failure = "OWNER_RECORD_INVALID";
            RequireEntries(dir, Files(n));
            CheckAcl(approval, fileAcl);
            CheckAcl(marker, Permissions<FileSecurity>(actor, true));
            string json = ReadLocked(record);
            oldId = ValidateExpired(actor, json, ReadLocked(ticket), now, n);
            if (index != null)
            {
                CheckAcl(pointer, fileAcl);
                if (ReadLocked(index) != Pointer(n, json)) throw new InvalidDataException();
            }
            // Fail closed even if interrupted between sealing and publication.
            failure = "OWNER_ARCHIVE_FAILED";
            Seal(record, actor);
            Seal(ticket, actor);
            if (index != null) Seal(index, actor);
        }
        MoveSealed(dir, archive, n, actor, privateDir, privateFile);
        return oldId;
    }

    internal static void MoveSealed(string dir, string archive, int n, SecurityIdentifier actor,
        DirectorySecurity privateDir, FileSecurity privateFile)
    {
        RequireEntries(dir, Files(n));
        foreach (string name in Files(n)) CheckAcl(Path.Combine(dir, name), privateFile, true);
        var acl = Directory.GetAccessControl(dir, Sections);
        acl.RemoveAccessRuleAll(new FileSystemAccessRule(actor, FileSystemRights.ReadAndExecute, AccessControlType.Allow));
        Directory.SetAccessControl(dir, acl);
        CheckAcl(dir, privateDir, true);
        Directory.Move(dir, archive);
        CheckAcl(archive, privateDir, true);
        RequireEntries(archive, Files(n));
        foreach (string name in Files(n)) CheckAcl(Path.Combine(archive, name), privateFile, true);
    }

    static int Stop(string code)
    {
        Console.Error.WriteLine(code);
        return 1;
    }

    static int Operate(string action, WindowsIdentity owner)
    {
        if (!new WindowsPrincipal(owner).IsInRole(Admin) || owner.User == null || owner.IsSystem)
            return Stop("OWNER_ADMIN_REQUIRED");
        if (!Environment.UserInteractive || Console.IsInputRedirected || Console.IsOutputRedirected)
            return Stop("INTERACTIVE_CONSOLE_REQUIRED");

        string parent = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
        if (!Path.IsPathRooted(parent)) return Stop("INVALID_PARENT");
        RequirePlain(parent, true);
        string root = Path.Combine(parent, "VNPT-N52");
        var folderAcl = Permissions<DirectorySecurity>(owner.User, false);
        var fileAcl = Permissions<FileSecurity>(owner.User, false);

        if (action == "issue") return Stop("RENEW_ONLY");
        CheckAcl(root, folderAcl);
        int n = Revision(root);
        string active = Path.Combine(root, "scope-" + n);
        CheckAcl(active, folderAcl);
        if (action == "revoke")
        {
            string approval = Path.Combine(active, Approval);
            CheckAcl(approval, fileAcl);
            Console.Write("Type REVOKE to revoke Scope " + n + ": ");
            if (Console.ReadLine() != "REVOKE") return Stop("CANCELLED");
            if (Revision(root) != n) return Stop("REVISION_CHANGED");
            failure = "OWNER_REVOKE_FAILED";
            File.Move(approval, Path.Combine(active, "revoked.json"));
            Console.WriteLine("REVOKED");
            return 0;
        }

        if (n >= MaxRevision) return Stop("REVISION_LIMIT");
        failure = "OWNER_HISTORY_INVALID";
        int next = n + 1;
        RequireEntries(active, Files(n));
        for (int i = 1; i < n; i++)
        {
            string previous = Path.Combine(root, "archive-" + i);
            CheckAcl(previous, PrivatePermissions<DirectorySecurity>(), true);
            string[] names = Files(i);
            RequireEntries(previous, names);
            foreach (string name in names) CheckAcl(Path.Combine(previous, name), PrivatePermissions<FileSecurity>(), true);
        }
        Console.WriteLine("Archive expired unused Scope " + n + ". Publish Scope " + next + ". Target revision stays 1.");
        Console.WriteLine("Local owner only. Verify UTC and the same Windows account as Engine.");
        Console.WriteLine("Current UTC " + Utc(DateTime.UtcNow));
        Console.WriteLine("One isolated crapi-web instance, Unix socket, no external network.");
        Console.WriteLine(Image);
        Console.WriteLine("One session, one GET http://crapi-web/health, expected 200. Request 10s, session 25s.");
        Console.WriteLine("Scope 30 minutes, grant from +2 to +27 minutes. No retry.");
        string confirmation = "RENEW R" + next + " ONE GET";
        Console.Write("Type " + confirmation + " to confirm: ");
        if (Console.ReadLine() != confirmation) return Stop("CANCELLED");

        // Publish the index, record and marker together with a same-parent rename.
        RequirePlain(parent, true);
        DateTime now = DateTime.UtcNow;
        failure = "OWNER_LAYOUT_INVALID";
        Guid oldId = ArchiveExpired(root, owner.User, now, n);
        failure = "OWNER_STAGE_FAILED";
        string staging = Path.Combine(root, "VNPT-N52.pending-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging, folderAcl);
        CheckAcl(staging, folderAcl);
        Guid id = Guid.NewGuid();
        if (id == oldId) throw new InvalidDataException();
        string json = Record(owner.User, id, now, next);
        WriteNew(Path.Combine(staging, Ticket), id.ToString("D"), Permissions<FileSecurity>(owner.User, true));
        WriteNew(Path.Combine(staging, Approval), json, fileAcl);
        WriteNew(Path.Combine(staging, Index), Pointer(next, json), fileAcl);
        CheckAcl(root, folderAcl);
        CheckAcl(staging, folderAcl);
        CheckAcl(Path.Combine(staging, Ticket), Permissions<FileSecurity>(owner.User, true));
        RequireEntries(staging, Files(next));
        RequireLayout(root, next, Path.GetFileName(staging));
        failure = "OWNER_PUBLISH_FAILED";
        DateTime publish = DateTime.UtcNow;
        if (publish < now || publish >= now.AddMinutes(2)) throw new InvalidDataException();
        Directory.Move(staging, Path.Combine(root, "scope-" + next));
        if (Revision(root) != next) throw new InvalidDataException();
        Console.WriteLine("RENEWED");
        Console.WriteLine("Scope UTC " + Utc(now) + " .. " + Utc(now.AddMinutes(30)));
        Console.WriteLine("Grant UTC " + Utc(now.AddMinutes(2)) + " .. " + Utc(now.AddMinutes(27)));
        return 0;
    }

    static int Main(string[] args)
    {
        try
        {
            if (args.Length != 1 || (args[0] != "issue" && args[0] != "renew" && args[0] != "revoke"))
                return Stop("USAGE: LabOwner.exe renew | revoke");
            using (var owner = WindowsIdentity.GetCurrent())
                return Operate(args[0], owner);
        }
        catch (Exception)
        {
            return Stop(failure);
        }
    }
}
