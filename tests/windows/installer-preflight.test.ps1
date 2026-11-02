# Synthetic, dependency-free regression tests. No installer/application is ever executed.
param([Parameter(Mandatory = $true)][string]$EvidenceDirectory)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'These path/account regressions require PowerShell 7 on Windows' }
. (Join-Path $PSScriptRoot 'installer-preflight.ps1')
$script:checks = @()
function Pass([string]$Name, [scriptblock]$Action) {
    & $Action | Out-Null
    $script:checks += [ordered]@{ name = $Name; status = 'PASS' }
}
function Reject([string]$Name, [string]$Expected, [scriptblock]$Action) {
    $rejected = $false
    try { & $Action | Out-Null } catch {
        if ($_.Exception.Message -notmatch $Expected) { throw }
        $rejected = $true
    }
    if (-not $rejected) { throw "Expected refusal: $Name" }
    $script:checks += [ordered]@{ name = $Name; status = 'PASS'; expectedRefusal = $true }
}
$repo = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$evidence = [IO.Path]::GetFullPath($EvidenceDirectory)
if (-not $evidence.StartsWith((Join-Path $repo 'artifacts') + '\', [StringComparison]::OrdinalIgnoreCase) -or (Test-Path -LiteralPath $evidence)) {
    throw 'Choose a new evidence directory under this checkout artifacts folder'
}
New-Item -ItemType Directory -Path $evidence | Out-Null
$profile = Join-Path $evidence 'synthetic-restored-fixture'
New-Item -ItemType Directory -Path $profile | Out-Null
$markerPath = Join-Path $profile 'xl-synthetic-profile.json'
[IO.File]::WriteAllText($markerPath, '{"formatVersion":1,"syntheticOnly":true}')
# A placeholder file tests path prerequisites only, not SQLite or restore integrity.
[IO.File]::WriteAllText((Join-Path $profile 'xl-billing-test-profile.sqlite3'), 'SYNTHETIC PREFLIGHT FILE; NOT A DATABASE')
$source = '1111111111111111111111111111111111111111'
function Report {
    return @{
        sourceRevision = $source; finishedAt = '2026-10-19T00:00:00Z'
        summary = @{ PASS = 2; FAIL = 0; BLOCKED = 0; SKIP = 15 }
        restoreProfileDirectory = $profile; restoreExpected = @{ businessName = 'Synthetic Installer QA' }
    }
}
function Write-Report($Value) { $Value | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $evidence 'results.json') }
Write-Report (Report)

try {
    Reject 'owner account with synthetic opt-in remains blocked' 'BLOCKED: installer lifecycle' { Assert-InstallerAccount 'HOST\Owner' $false '' '' }
    Reject 'owner account cannot assert disposable status' 'BLOCKED: installer lifecycle' { Assert-InstallerAccount 'HOST\Owner' $true '' '' }
    Reject 'owner account cannot mimic hosted runner using environment variables' 'BLOCKED: installer lifecycle' { Assert-InstallerAccount 'HOST\Owner' $false 'true' 'github-hosted' }
    Reject 'self-hosted runner is not proof of a disposable VM' 'BLOCKED: installer lifecycle' { Assert-InstallerAccount 'HOST\runneradmin' $false 'true' 'self-hosted' }
    Reject 'QA naming without explicit opt-in is insufficient' 'BLOCKED: installer lifecycle' { Assert-InstallerAccount 'HOST\xl-billing-qa' $false '' '' }
    Pass 'dedicated named QA account requires explicit disposable opt-in' { if ((Assert-InstallerAccount 'VM\xl-billing-qa' $true '' '') -ne 'EXPLICIT_DISPOSABLE_QA_ACCOUNT') { throw 'Wrong route' } }
    Pass 'ephemeral hosted Windows runner classification remains supported' { if ((Assert-InstallerAccount 'VM\runneradmin' $false 'true' 'github-hosted') -ne 'EPHEMERAL_HOSTED_RUNNER') { throw 'Wrong route' } }
    Reject 'existing installation blocks clean-install harness' 'existing XL Billing' { Assert-InstallerCleanAccount @('Synthetic existing registration') $false }
    Reject 'existing default workspace blocks clean-install harness' 'existing XL Billing' { Assert-InstallerCleanAccount @() $true }
    Pass 'empty isolated account prerequisite' { Assert-InstallerCleanAccount @() $false }
    Pass 'completed native report and explicitly synthetic profile accepted' { $result = Read-InstallerNativeEvidence $evidence $source; if ($result.restoreExpected.businessName -ne 'Synthetic Installer QA') { throw 'Lost expected identity' } }
    Reject 'source mismatch is rejected before installer execution' 'revisions differ' { Read-InstallerNativeEvidence $evidence ('2' * 40) }
    $bad = Report; $bad.summary.FAIL = 1; Write-Report $bad
    Reject 'failed native run rejected' 'without FAIL or BLOCKED' { Read-InstallerNativeEvidence $evidence $source }
    $bad = Report; $bad.summary.BLOCKED = 1; Write-Report $bad
    Reject 'blocked native run rejected' 'without FAIL or BLOCKED' { Read-InstallerNativeEvidence $evidence $source }
    $bad = Report; $bad.summary.PASS = '2'; Write-Report $bad
    Reject 'string counters are not valid completion evidence' 'valid completed summary' { Read-InstallerNativeEvidence $evidence $source }
    $bad = Report; $bad.Remove('restoreExpected'); Write-Report $bad
    Reject 'focused report missing installed-launch prerequisites is rejected early' 'explicitly identify' { Read-InstallerNativeEvidence $evidence $source }
    $bad = Report; $bad.restoreProfileDirectory = $repo; Write-Report $bad
    Reject 'restored profile cannot escape evidence ownership' 'inside the supplied evidence' { Read-InstallerNativeEvidence $evidence $source }
    Write-Report (Report)
    [IO.File]::WriteAllText($markerPath, '{"formatVersion":1,"syntheticOnly":false}')
    Reject 'non-synthetic profile rejected' 'explicitly synthetic' { Read-InstallerNativeEvidence $evidence $source }
    [IO.File]::WriteAllText($markerPath, '{"formatVersion":1,"syntheticOnly":"true"}')
    Reject 'string synthetic flag rejected' 'explicitly synthetic' { Read-InstallerNativeEvidence $evidence $source }
    [IO.File]::WriteAllText($markerPath, '{"formatVersion":1,"syntheticOnly":true}')
    [IO.File]::WriteAllText((Join-Path $profile 'xl-imported-profile.json'), '{"formatVersion":1,"syntheticOnly":false}')
    Reject 'real imported provenance cannot be relabelled with a synthetic marker' 'Real imported profiles' { Read-InstallerNativeEvidence $evidence $source }
    Reject 'UNC paths rejected' 'network paths are refused' { Resolve-InstallerRegularPath '\\server\profile' $true }

    # Exercise the actual entry point on the current owner account. Even forged
    # hosted-runner variables and explicit opt-in must stop before Start-Process.
    $old = @{}
    foreach ($key in @('XL_WINDOWS_ACCEPTANCE_SYNTHETIC', 'GITHUB_ACTIONS', 'RUNNER_ENVIRONMENT')) { $old[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
    $script:launchAttempts = 0
    function Start-Process { $script:launchAttempts++; throw 'TEST FAILURE: process launch reached' }
    try {
        $env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC = '1'; $env:GITHUB_ACTIONS = 'true'; $env:RUNNER_ENVIRONMENT = 'github-hosted'
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        if (($identity -split '\\')[-1] -match '^xl-billing-qa(?:-[a-z0-9]+)?$|^runneradmin$') { throw 'Owner-account refusal regression must run on an ordinary development account' }
        Reject 'actual installer entry point refuses current account before paths or execution' 'BLOCKED: installer lifecycle' {
            & (Join-Path $PSScriptRoot 'installer-acceptance.ps1') -Installer (Join-Path $evidence 'nonexistent-setup.exe') -EvidenceDirectory $evidence -SourceRevision $source -DisposableAccount -PreflightOnly
        }
        if ($script:launchAttempts -ne 0) { throw 'Process launcher was reached' }
    } finally {
        Remove-Item Function:Start-Process
        foreach ($entry in $old.GetEnumerator()) { [Environment]::SetEnvironmentVariable($entry.Key, $entry.Value, 'Process') }
    }
    $report = [ordered]@{ status = 'PASS'; platform = [Environment]::OSVersion.VersionString; tests = $script:checks.Count; installerExecuted = $false; applicationLaunched = $false; checks = $script:checks; limitations = @('Guard/path/evidence regressions only. No installer lifecycle, SQLite or native GUI acceptance is established.') }
    $report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $evidence 'preflight-tests.json')
    $report | ConvertTo-Json -Depth 6
} catch {
    [ordered]@{ status = 'FAIL'; error = $_.Exception.Message; checks = $script:checks } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $evidence 'preflight-tests.json')
    throw
}
