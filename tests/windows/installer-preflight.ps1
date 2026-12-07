# Read-only prerequisites. Dot-sourcing this file never installs, launches or deletes anything.
function Assert-InstallerAccount {
    param(
        [string]$IdentityName,
        [bool]$DisposableAccount,
        [string]$GithubActions,
        [string]$RunnerEnvironment
    )
    $account = ($IdentityName -split '\\')[-1]
    if ($GithubActions -ceq 'true' -and $RunnerEnvironment -ceq 'github-hosted' -and $account -ieq 'runneradmin') {
        return 'EPHEMERAL_HOSTED_RUNNER'
    }
    if ($DisposableAccount -and $account -match '^xl-billing-qa(?:-[a-z0-9]+)?$') {
        return 'EXPLICIT_DISPOSABLE_QA_ACCOUNT'
    }
    throw 'BLOCKED: installer lifecycle requires a dedicated xl-billing-qa account with -DisposableAccount, or an ephemeral hosted runner. Never use the owner account.'
}

function Resolve-InstallerRegularPath {
    param([string]$Value, [bool]$Directory)
    if ([string]::IsNullOrWhiteSpace($Value) -or -not [IO.Path]::IsPathFullyQualified($Value) -or $Value.StartsWith('\\')) {
        throw 'An existing absolute local path is required; network paths are refused'
    }
    $path = [IO.Path]::GetFullPath($Value)
    $entry = Get-Item -LiteralPath $path -Force -ErrorAction Stop
    if ($entry.PSIsContainer -ne $Directory) { throw 'Unexpected file/directory kind in installer prerequisites' }
    $current = $entry
    while ($null -ne $current) {
        if (($current.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'Installer prerequisite paths must not contain links or reparse points' }
        $current = if ($current.PSIsContainer) { $current.Parent } else { $current.Directory }
    }
    return $path
}

function Assert-InstallerCleanAccount {
    param([string[]]$ExistingRegistrations, [bool]$DefaultProfileExists)
    if ($ExistingRegistrations.Count -gt 0 -or $DefaultProfileExists) {
        throw 'BLOCKED: existing XL Billing installation or default workspace detected. Use a fresh disposable account/VM; do not upgrade or uninstall an existing installation with this harness.'
    }
}

function Test-InstallerDefaultWorkspace {
    param(
        [Parameter(Mandatory = $true)][string]$RoamingDirectory,
        [Parameter(Mandatory = $true)][string]$LocalDirectory
    )
    # Rust uses Roaming AppData for its database/selection pointer. WebView2
    # adds EBWebView under Local AppData; the synthetic PDF command creates
    # acceptance-prints under Roaming AppData. Classify metadata only.
    $roots = @(
        @{ Path = $RoamingDirectory; Allowed = 'acceptance-prints'; PdfOnly = $true },
        @{ Path = $LocalDirectory; Allowed = 'EBWebView'; PdfOnly = $false }
    )
    foreach ($root in $roots) {
        if (-not [IO.Path]::IsPathFullyQualified($root.Path) -or $root.Path.StartsWith('\\')) {
            throw 'Installer workspace roots require absolute local paths; network paths are refused'
        }
        try { $entry = Get-Item -LiteralPath $root.Path -Force -ErrorAction Stop }
        catch [System.Management.Automation.ItemNotFoundException] { continue }
        if (-not $entry.PSIsContainer) { return $true }
        $directory = Resolve-InstallerRegularPath $entry.FullName $true
        foreach ($child in Get-ChildItem -LiteralPath $directory -Force -ErrorAction Stop) {
            if ($child.Name -ne $root.Allowed -or -not $child.PSIsContainer) { return $true }
            $null = Resolve-InstallerRegularPath $child.FullName $true
            $pending = [Collections.Generic.Stack[string]]::new()
            $pending.Push($child.FullName)
            while ($pending.Count -gt 0) {
                foreach ($item in Get-ChildItem -LiteralPath ($pending.Pop()) -Force -ErrorAction Stop) {
                    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
                        throw 'Installer cache/QA output must not contain links or reparse points'
                    }
                    if ($root.PdfOnly) {
                        if ($item.PSIsContainer -or $item.Name -notmatch '^invoice-[a-zA-Z0-9-]+\.pdf$') { return $true }
                    } else {
                        # Never classify an XL profile/backup file as browser cache.
                        if ($item.Name -like 'xl-*') { return $true }
                        if ($item.PSIsContainer) { $pending.Push($item.FullName) }
                    }
                }
            }
        }
    }
    return $false
}

function Get-InstallerRegistrations {
    # Installation metadata only. Never open any business database or profile contents.
    foreach ($root in @(
        'Registry::HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Uninstall',
        'Registry::HKEY_CURRENT_USER\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall',
        'Registry::HKEY_LOCAL_MACHINE\Software\Microsoft\Windows\CurrentVersion\Uninstall',
        'Registry::HKEY_LOCAL_MACHINE\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall'
    )) {
        if (Test-Path -LiteralPath $root) {
            foreach ($key in Get-ChildItem -LiteralPath $root -ErrorAction Stop) {
                $displayName = $key.GetValue('DisplayName', '')
                if ("$($key.PSChildName) $displayName" -match '(?i)xl[ -]?billing|in\.xlbilling') { $key.Name }
            }
        }
    }
}

function Read-InstallerNativeEvidence {
    param([string]$EvidenceDirectory, [string]$SourceRevision)
    if ($SourceRevision -notmatch '^[0-9a-fA-F]{40}$') { throw 'Supply the exact 40-character build SourceRevision' }
    $evidence = Resolve-InstallerRegularPath $EvidenceDirectory $true
    $reportPath = Resolve-InstallerRegularPath (Join-Path $evidence 'results.json') $false
    $report = [IO.File]::ReadAllText($reportPath, [Text.UTF8Encoding]::new($false, $true)) | ConvertFrom-Json
    if ($report.sourceRevision -ine $SourceRevision) { throw 'Native acceptance and installer build revisions differ' }
    foreach ($key in @('PASS', 'FAIL', 'BLOCKED')) {
        $count = $report.summary.$key
        if (($count -isnot [int] -and $count -isnot [long]) -or $count -lt 0) { throw 'Native acceptance has no valid completed summary' }
    }
    if (-not $report.finishedAt -or $report.summary.PASS -lt 1 -or $report.summary.FAIL -ne 0 -or $report.summary.BLOCKED -ne 0) {
        throw 'Native acceptance must finish without FAIL or BLOCKED results before installer execution'
    }
    if ([string]::IsNullOrWhiteSpace($report.restoreProfileDirectory) -or [string]::IsNullOrWhiteSpace($report.restoreExpected.businessName)) {
        throw 'Native evidence must explicitly identify restoreProfileDirectory and restoreExpected.businessName. A focused workspace-tools report alone does not certify the installer prerequisites.'
    }
    $profile = Resolve-InstallerRegularPath $report.restoreProfileDirectory $true
    if (-not $profile.StartsWith($evidence.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'The restored test profile must remain inside the supplied evidence directory'
    }
    $markerPath = Resolve-InstallerRegularPath (Join-Path $profile 'xl-synthetic-profile.json') $false
    if ((Get-Item -LiteralPath $markerPath).Length -gt 4096) { throw 'Synthetic profile marker is too large' }
    $marker = [IO.File]::ReadAllText($markerPath, [Text.UTF8Encoding]::new($false, $true)) | ConvertFrom-Json
    if (($marker.formatVersion -isnot [int] -and $marker.formatVersion -isnot [long]) -or $marker.formatVersion -ne 1 -or $marker.syntheticOnly -isnot [bool] -or -not $marker.syntheticOnly) {
        throw 'Only a version-one explicitly synthetic restored profile is accepted'
    }
    if (Test-Path -LiteralPath (Join-Path $profile 'xl-imported-profile.json')) {
        $importPath = Resolve-InstallerRegularPath (Join-Path $profile 'xl-imported-profile.json') $false
        if ((Get-Item -LiteralPath $importPath).Length -gt 4096) { throw 'Imported profile marker is too large' }
        $import = [IO.File]::ReadAllText($importPath, [Text.UTF8Encoding]::new($false, $true)) | ConvertFrom-Json
        if ($import.syntheticOnly -isnot [bool] -or -not $import.syntheticOnly) { throw 'Real imported profiles are prohibited in installer acceptance' }
    }
    $null = Resolve-InstallerRegularPath (Join-Path $profile 'xl-billing-test-profile.sqlite3') $false
    $restoredMarker = Resolve-InstallerRegularPath (Join-Path $profile 'xl-restored-profile.json') $false
    if ((Get-Item -LiteralPath $restoredMarker).Length -gt 16384) { throw 'Restored workspace marker is too large' }
    $identity = Get-Content -LiteralPath $restoredMarker -Raw | ConvertFrom-Json
    $restoredId = [guid]::Empty
    if ($identity.formatVersion -ne 1 -or -not [guid]::TryParse([string]$identity.workspaceId, [ref]$restoredId)) {
        throw 'Native acceptance did not provide a restored workspace identity'
    }
    $backup = Resolve-InstallerRegularPath $report.restoreBackupDirectory $true
    if (-not $backup.StartsWith($evidence.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase) -or $backup -ieq $profile) {
        throw 'The original backup must be separate and inside the supplied evidence directory'
    }
    $backupManifest = Resolve-InstallerRegularPath (Join-Path $backup 'manifest.json') $false
    if ((Get-Item -LiteralPath $backupManifest).Length -gt 16384) { throw 'Backup manifest is too large' }
    $manifest = Get-Content -LiteralPath $backupManifest -Raw | ConvertFrom-Json
    $backupDatabase = Resolve-InstallerRegularPath (Join-Path $backup 'xl-billing-test-profile.sqlite3') $false
    if ($report.restoreBackupSha256 -notmatch '^[0-9a-f]{64}$' -or
        $manifest.databaseSha256 -ine $report.restoreBackupSha256 -or
        (Get-FileHash -LiteralPath $backupDatabase -Algorithm SHA256).Hash -ine $report.restoreBackupSha256) {
        throw 'Original backup checksum differs from native acceptance'
    }
    return $report
}
