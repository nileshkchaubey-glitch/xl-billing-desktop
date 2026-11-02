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
    return $report
}
