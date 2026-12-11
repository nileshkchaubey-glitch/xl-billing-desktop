# Read-only operator inventory. The native updater's authenticated
# metadata, release-control and recovery checks remain the authority.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$ExpectedInstallerSha256,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$ExpectedPublisherCertSha256,
    [Parameter(Mandatory)][string]$WorkspaceFolder,
    [Parameter(Mandatory)][string]$RecoveryFolder
)

$ErrorActionPreference = 'Stop'

function Get-LocalDiskNumber([string]$Folder) {
    $item = Get-Item -LiteralPath $Folder -Force
    if (!$item.PSIsContainer -or !$item.PSDrive) { throw 'Expected a local directory.' }
    $root = $item.PSDrive.Root
    if ($root -notmatch '^([A-Za-z]):\\$') { throw 'No simple local drive mapping.' }
    $letter = $Matches[1]
    $parent = $item
    while ($parent) {
        if ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw 'A folder ancestor is a reparse point; disk identity not verified.'
        }
        $parent = $parent.Parent
    }
    $partitions = @(Get-Partition -DriveLetter $letter)
    if ($partitions.Count -ne 1) { throw 'No unique partition mapping.' }
    $disk = Get-Disk -Number $partitions[0].DiskNumber
    if ($disk.IsOffline) { throw 'The mapped disk is offline.' }
    return [int]$disk.Number
}

$flags = [System.Collections.Generic.List[string]]::new()
$item = Get-Item -LiteralPath $Installer -Force
if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'The installer must be a regular file.'
}
$actualFileHash = (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash
if ($actualFileHash -ne $ExpectedInstallerSha256) { $flags.Add('InstallerHashMismatch') }
$sig = Get-AuthenticodeSignature -LiteralPath $item.FullName
if ($sig.Status.ToString() -ne 'Valid') { $flags.Add('WindowsPublisherNotTrusted') }
$actualPublisherHash = $null
if ($sig.SignerCertificate) {
    $hasher = [Security.Cryptography.SHA256]::Create()
    try {
        $actualPublisherHash = [BitConverter]::ToString(
            $hasher.ComputeHash($sig.SignerCertificate.RawData)
        ).Replace('-', '')
    } finally { $hasher.Dispose() }
}
if ($actualPublisherHash -ne $ExpectedPublisherCertSha256) { $flags.Add('PublisherPinMismatch') }
$sourceDisk = $null
$recoveryDisk = $null
try { $sourceDisk = Get-LocalDiskNumber $WorkspaceFolder } catch { $flags.Add('WorkspaceDiskUnverified') }
try { $recoveryDisk = Get-LocalDiskNumber $RecoveryFolder } catch { $flags.Add('RecoveryDiskUnverified') }
if ($null -ne $sourceDisk -and $null -ne $recoveryDisk -and $sourceDisk -eq $recoveryDisk) {
    $flags.Add('SameDiskRecovery')
}

[ordered]@{
    scope = 'Read-only preliminary inventory; never authorizes staging, installation, recovery or restart clearance.'
    installerSha256 = $actualFileHash
    windowsSignatureStatus = $sig.Status.ToString()
    signerCertSha256 = $actualPublisherHash
    workspaceDisk = $sourceDisk
    recoveryDisk = $recoveryDisk
    blockers = @($flags.ToArray())
} | ConvertTo-Json -Depth 3

if ($flags.Count -gt 0) { exit 2 }
