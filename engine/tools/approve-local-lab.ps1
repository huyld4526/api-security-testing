# Operator-only provisioning. Review and run separately as the local lab owner.
# Never launched by Engine. One issuance, no replace, reset or automatic renewal.
param([switch]$Revoke)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$me = [Security.Principal.WindowsIdentity]::GetCurrent()
$admin = [Security.Principal.SecurityIdentifier]::new('S-1-5-32-544')
$system = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
if (![Security.Principal.WindowsPrincipal]::new($me).IsInRole($admin)) { throw 'OWNER_ADMIN_REQUIRED' }
$parent = [Environment]::GetFolderPath('CommonApplicationData')
$root = [IO.Path]::Combine($parent, 'VNPT-N52')
if ([IO.File]::GetAttributes($parent) -band [IO.FileAttributes]::ReparsePoint) { throw 'UNSAFE_PARENT' }

function New-LabAccessControl([string]$kind) {
    $acl = if ($kind -eq 'Directory') {
        [Security.AccessControl.DirectorySecurity]::new()
    } else {
        [Security.AccessControl.FileSecurity]::new()
    }
    $acl.SetAccessRuleProtection($true, $false)
    $acl.SetOwner($admin)
    $rights = if ($kind -eq 'Ticket') { 'ReadAndExecute, Delete' } else { 'ReadAndExecute' }
    foreach ($id in @($admin, $system)) {
        $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($id,'FullControl','Allow'))
    }
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($me.User,$rights,'Allow'))
    return $acl
}

function Write-LabFile([string]$name, [string]$kind, [string]$value) {
    $file = [IO.FileStream]::new([IO.Path]::Combine($root,$name),[IO.FileMode]::CreateNew,
        [Security.AccessControl.FileSystemRights]::Write,[IO.FileShare]::None,4096,
        [IO.FileOptions]::WriteThrough,(New-LabAccessControl $kind))
    try {
        $bytes = [Text.Encoding]::ASCII.GetBytes($value)
        $file.Write($bytes,0,$bytes.Length)
        $file.Flush($true)
    } finally { $file.Dispose() }
}

if (!$Revoke) {
    if (Test-Path -LiteralPath $root) { throw 'ALREADY_PROVISIONED' }
    Write-Host 'LOCAL LAB ONLY. One new isolated crapi-web instance from the pinned local image.'
    Write-Host 'One session, one GET http://crapi-web/health over Unix socket, expected 200.'
    Write-Host 'Scope 15 min, grant +2 to +12 min UTC. Confirm clock and same Windows account.'
    if ((Read-Host 'Owner approval: type APPROVE ONE GET') -cne 'APPROVE ONE GET') { throw 'CANCELLED' }
    if (Test-Path -LiteralPath $root) { throw 'ALREADY_PROVISIONED' }
    [void][IO.Directory]::CreateDirectory($root,(New-LabAccessControl 'Directory'))
}
if ([IO.File]::GetAttributes($root) -band [IO.FileAttributes]::ReparsePoint) { throw 'UNSAFE_DIRECTORY' }
$sections = [Security.AccessControl.AccessControlSections]'Owner,Access'
if ([IO.Directory]::GetAccessControl($root).GetSecurityDescriptorSddlForm($sections) -cne
    (New-LabAccessControl 'Directory').GetSecurityDescriptorSddlForm($sections)) { throw 'INVALID_ACL' }
if ($Revoke) {
    $approval = [IO.Path]::Combine($root,'approval.json')
    [IO.File]::Move($approval,[IO.Path]::Combine($root,'revoked.json'))
    Write-Host 'REVOKED'
    return
}
$now = [DateTime]::UtcNow
function Format-LabUtc([int]$minutes) {
    $now.AddMinutes($minutes).ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'",[Globalization.CultureInfo]::InvariantCulture)
}
$hash = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::ASCII.GetBytes($me.User.Value))
$id = [Guid]::NewGuid().ToString('D')
$approval = [ordered]@{
    ticket = $id
    subjectId = 'win-' + [BitConverter]::ToString($hash).Replace('-','').ToLowerInvariant()
    projectId = 'vnpt-n52-crapi-lab'
    targetId = 'crapi-web-lab'
    targetRevision = '1'
    scopeId = 'crapi-web-health'
    scopeRevision = '1'
    origin = 'http://crapi-web'
    method = 'GET'
    path = '/health'
    transport = 'unix'
    image = 'crapi/crapi-web@sha256:b27d246c646bd33898e7d1d2095b6e7576c0993a7b81a73aa7386929493d7151'
    status = 'APPROVED'
    expectedStatus = 200
    maxRequests = 1
    requestTimeoutMs = 10000
    executionTimeoutMs = 25000
    validFrom = Format-LabUtc 0
    expiresAt = Format-LabUtc 15
    grantFrom = Format-LabUtc 2
    grantUntil = Format-LabUtc 12
}
Write-LabFile 'ticket' 'Ticket' $id
Write-LabFile 'approval.json' 'File' ($approval | ConvertTo-Json -Compress)
Write-Host "Scope UTC $($approval.validFrom) .. $($approval.expiresAt)"
Write-Host "Grant UTC $($approval.grantFrom) .. $($approval.grantUntil)"
