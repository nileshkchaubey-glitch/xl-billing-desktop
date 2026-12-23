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
$restoredMarker = Join-Path $profile 'xl-restored-profile.json'
$restoreIdentity = '{"formatVersion":1,"workspaceId":"6f540189-5ec7-4bfe-999b-818dbdb381aa"}'
[IO.File]::WriteAllText($restoredMarker, $restoreIdentity)
$backup = Join-Path $evidence 'original-backup'
New-Item -ItemType Directory -Path $backup | Out-Null
$backupDb = Join-Path $backup 'xl-billing-test-profile.sqlite3'
[IO.File]::WriteAllText($backupDb, 'SYNTHETIC BACKUP PREFLIGHT FILE')
$backupSha = (Get-FileHash -LiteralPath $backupDb -Algorithm SHA256).Hash.ToLowerInvariant()
@{ databaseSha256 = $backupSha } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $backup 'manifest.json')
$source = '1111111111111111111111111111111111111111'
function Report {
    return @{
        sourceRevision = $source; finishedAt = '2026-10-19T00:00:00Z'
        summary = @{ PASS = 2; FAIL = 0; BLOCKED = 0; SKIP = 15 }
        restoreProfileDirectory = $profile; restoreExpected = @{ businessName = 'Synthetic Installer QA' }
        restoreBackupDirectory = $backup; restoreBackupSha256 = $backupSha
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

    # Every path below belongs to a newly-created synthetic fixture.
    function New-WorkspaceFixture([string]$Name) {
        $root = Join-Path $evidence ("workspace-" + $Name)
        New-Item -ItemType Directory -Path $root | Out-Null
        return @{ RoamingDirectory = (Join-Path $root 'roaming'); LocalDirectory = (Join-Path $root 'local') }
    }
    function Fixture-Folder([string]$Path) { New-Item -ItemType Directory -Force -Path $Path | Out-Null }
    function Fixture-File([string]$Path) {
        Fixture-Folder ([IO.Path]::GetDirectoryName($Path))
        [IO.File]::WriteAllText($Path, 'SYNTHETIC GUARD FIXTURE; NOT BUSINESS DATA')
    }
    function Assert-WorkspaceFixture($Roots) {
        Assert-InstallerCleanAccount @() (Test-InstallerDefaultWorkspace @Roots)
    }

    $missing = New-WorkspaceFixture 'missing'
    Pass 'absent Local and Roaming roots accepted' { Assert-WorkspaceFixture $missing }
    $empty = New-WorkspaceFixture 'empty'
    Fixture-Folder $empty.RoamingDirectory; Fixture-Folder $empty.LocalDirectory
    Pass 'empty roots are not a workspace' { Assert-WorkspaceFixture $empty }
    $cache = New-WorkspaceFixture 'cache'
    $cacheFile = Join-Path $cache.LocalDirectory 'EBWebView/Default/Cache/synthetic-cache'
    $printFile = Join-Path $cache.RoamingDirectory 'acceptance-prints/invoice-qa-a5.pdf'
    Fixture-File $cacheFile; Fixture-File $printFile
    $cacheHash = (Get-FileHash $cacheFile -Algorithm SHA256).Hash
    $printHash = (Get-FileHash $printFile -Algorithm SHA256).Hash
    Pass 'WebView cache plus native QA PDFs do not masquerade as a workspace' { Assert-WorkspaceFixture $cache }

    $roamingDatabase = New-WorkspaceFixture 'roaming-database'
    $databaseFile = Join-Path $roamingDatabase.RoamingDirectory 'xl-billing-test-profile.sqlite3'
    Fixture-File $databaseFile
    $databaseHash = (Get-FileHash $databaseFile -Algorithm SHA256).Hash
    Reject 'Roaming database blocks even with absent Local root' 'existing XL Billing' { Assert-WorkspaceFixture $roamingDatabase }
    $pointer = New-WorkspaceFixture 'pointer'
    Fixture-File (Join-Path $pointer.LocalDirectory 'EBWebView/Default/Cache/data')
    Fixture-File (Join-Path $pointer.RoamingDirectory 'xl-active-profile.json')
    Reject 'Roaming active-profile pointer blocks despite browser cache' 'existing XL Billing' { Assert-WorkspaceFixture $pointer }
    $localDatabase = New-WorkspaceFixture 'local-database'
    Fixture-File (Join-Path $localDatabase.LocalDirectory 'xl-billing-test-profile.sqlite3')
    Reject 'legacy Local database remains protected' 'existing XL Billing' { Assert-WorkspaceFixture $localDatabase }
    $unknownLocal = New-WorkspaceFixture 'unknown-local'
    Fixture-File (Join-Path $unknownLocal.LocalDirectory 'unknown.txt')
    Reject 'unknown Local entry is not silently classified as cache' 'existing XL Billing' { Assert-WorkspaceFixture $unknownLocal }
    $unknownRoaming = New-WorkspaceFixture 'unknown-roaming'
    Fixture-Folder (Join-Path $unknownRoaming.RoamingDirectory 'backups')
    Reject 'unknown Roaming backup directory remains protected' 'existing XL Billing' { Assert-WorkspaceFixture $unknownRoaming }
    $badPrint = New-WorkspaceFixture 'bad-print'
    Fixture-File (Join-Path $badPrint.RoamingDirectory 'acceptance-prints/private.sqlite3')
    Reject 'non-PDF content cannot hide in QA print output' 'existing XL Billing' { Assert-WorkspaceFixture $badPrint }
    $printDirectory = New-WorkspaceFixture 'print-directory'
    Fixture-Folder (Join-Path $printDirectory.RoamingDirectory 'acceptance-prints/backup')
    Reject 'nested print-output directories remain blocked' 'existing XL Billing' { Assert-WorkspaceFixture $printDirectory }
    $hiddenProfile = New-WorkspaceFixture 'profile-in-cache'
    Fixture-File (Join-Path $hiddenProfile.LocalDirectory 'EBWebView/Default/xl-active-profile.json')
    Reject 'XL profile files inside a cache tree remain protected' 'existing XL Billing' { Assert-WorkspaceFixture $hiddenProfile }
    $cacheAsFile = New-WorkspaceFixture 'cache-as-file'
    Fixture-File (Join-Path $cacheAsFile.LocalDirectory 'EBWebView')
    Reject 'cache name must be a directory' 'existing XL Billing' { Assert-WorkspaceFixture $cacheAsFile }
    $rootAsFile = New-WorkspaceFixture 'root-as-file'
    Fixture-File $rootAsFile.RoamingDirectory
    Reject 'root file cannot be mistaken for an empty workspace' 'existing XL Billing' { Assert-WorkspaceFixture $rootAsFile }

    $target = Join-Path $evidence 'synthetic-junction-target'
    Fixture-Folder $target
    $linkedCache = New-WorkspaceFixture 'cache-junction'
    Fixture-Folder $linkedCache.LocalDirectory
    New-Item -ItemType Junction -Path (Join-Path $linkedCache.LocalDirectory 'EBWebView') -Target $target | Out-Null
    Reject 'cache root junction is refused without following it' 'links or reparse' { Assert-WorkspaceFixture $linkedCache }
    $nestedLink = New-WorkspaceFixture 'nested-junction'
    Fixture-Folder (Join-Path $nestedLink.LocalDirectory 'EBWebView')
    New-Item -ItemType Junction -Path (Join-Path $nestedLink.LocalDirectory 'EBWebView/Default') -Target $target | Out-Null
    Reject 'nested browser-cache junction is refused' 'links or reparse' { Assert-WorkspaceFixture $nestedLink }
    $rootLink = New-WorkspaceFixture 'root-junction'
    New-Item -ItemType Junction -Path $rootLink.RoamingDirectory -Target $target | Out-Null
    Reject 'default workspace root junction is refused' 'links or reparse' { Assert-WorkspaceFixture $rootLink }
    $printLink = New-WorkspaceFixture 'print-junction'
    Fixture-Folder (Join-Path $printLink.RoamingDirectory 'acceptance-prints')
    New-Item -ItemType Junction -Path (Join-Path $printLink.RoamingDirectory 'acceptance-prints/linked-output') -Target $target | Out-Null
    Reject 'QA print-output junction is refused' 'links or reparse' { Assert-WorkspaceFixture $printLink }
    Reject 'relative default workspace root is refused' 'absolute local paths' { Test-InstallerDefaultWorkspace -RoamingDirectory 'relative' -LocalDirectory $missing.LocalDirectory }
    Reject 'network default workspace root is refused' 'network paths' { Test-InstallerDefaultWorkspace -RoamingDirectory '\\server\share' -LocalDirectory $missing.LocalDirectory }
    Pass 'metadata classification preserves synthetic cache, PDF and protected database bytes' {
        if ((Get-FileHash $cacheFile -Algorithm SHA256).Hash -ne $cacheHash -or
            (Get-FileHash $printFile -Algorithm SHA256).Hash -ne $printHash -or
            (Get-FileHash $databaseFile -Algorithm SHA256).Hash -ne $databaseHash) { throw 'Fixture bytes changed' }
    }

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
    $bad = Report; $bad.restoreBackupDirectory = $profile; Write-Report $bad
    Reject 'original backup must be separate from the selected copy' 'must be separate' { Read-InstallerNativeEvidence $evidence $source }
    $bad = Report; $bad.restoreBackupSha256 = 'f' * 64; Write-Report $bad
    Reject 'source checksum must agree with the backup bytes and manifest' 'checksum differs' { Read-InstallerNativeEvidence $evidence $source }
    Write-Report (Report)
    [IO.File]::WriteAllText($restoredMarker, '{"formatVersion":1,"workspaceId":"invalid"}')
    Reject 'raw marker without valid restoration identity cannot certify native evidence' 'restored workspace identity' { Read-InstallerNativeEvidence $evidence $source }
    [IO.File]::WriteAllText($restoredMarker, $restoreIdentity)
    [IO.File]::WriteAllText($markerPath, '{"formatVersion":1,"syntheticOnly":false}')
    Reject 'non-synthetic profile rejected' 'explicitly synthetic' { Read-InstallerNativeEvidence $evidence $source }
    [IO.File]::WriteAllText($markerPath, '{"formatVersion":1,"syntheticOnly":"true"}')
    Reject 'string synthetic flag rejected' 'explicitly synthetic' { Read-InstallerNativeEvidence $evidence $source }
    [IO.File]::WriteAllText($markerPath, '{"formatVersion":1,"syntheticOnly":true}')
    [IO.File]::WriteAllText((Join-Path $profile 'xl-imported-profile.json'), '{"formatVersion":1,"syntheticOnly":false}')
    Reject 'real imported provenance cannot be relabelled with a synthetic marker' 'Real imported profiles' { Read-InstallerNativeEvidence $evidence $source }
    Reject 'UNC paths rejected' 'network paths are refused' { Resolve-InstallerRegularPath '\\server\profile' $true }

    # Test the restored-business navigation rule using synthetic callbacks only.
    . (Join-Path $PSScriptRoot 'installer-navigation.ps1')
    Pass 'visible restored business requires no navigation change' {
        $actual = Wait-InstallerRestoredBusiness 'Synthetic QA' { param($name, $enabled) if ($name -ceq 'Synthetic QA') { 'business' } } { throw 'Unexpected navigation invoke' } -TimeoutSeconds 0
        if ($actual -ne 'ALREADY_VISIBLE') { throw 'Wrong visibility result' }
    }
    Pass 'Focus Mode opens navigation once and checks exact restored identity' {
        $script:opened = 0
        $actual = Wait-InstallerRestoredBusiness 'Synthetic QA' {
            param($name, $enabled)
            if ($name -ceq 'Show navigation' -and $enabled) { return 'show-control' }
            if ($name -ceq 'Synthetic QA' -and $script:opened -eq 1) { return 'business' }
        } { param($control) if ($control -ne 'show-control') { throw 'Wrong control' }; $script:opened++ } -TimeoutSeconds 0
        if ($actual -ne 'EXPANDED_NAVIGATION' -or $script:opened -ne 1) { throw 'Navigation was not invoked exactly once' }
    }
    Reject 'expanding navigation without the expected business still fails' 'did not render the restored business' {
        Wait-InstallerRestoredBusiness 'Synthetic QA' { param($name, $enabled) if ($name -ceq 'Show navigation' -and $enabled) { 'show-control' } } { param($control) } -TimeoutSeconds 0
    }
    Reject 'missing or disabled navigation cannot satisfy restored identity' 'did not render the restored business' {
        Wait-InstallerRestoredBusiness 'Synthetic QA' { param($name, $enabled) } { throw 'Unexpected navigation invoke' } -TimeoutSeconds 0
    }

    Pass 'Show navigation uses collapsed ExpandCollapse instead of Invoke' {
        $script:expandCount = 0
        $pattern = [pscustomobject]@{ Current = [pscustomobject]@{ ExpandCollapseState = 'Collapsed' } }
        $pattern | Add-Member ScriptMethod Expand { $script:expandCount++ }
        Expand-InstallerNavigationControl -Control 'show-button' -GetExpansionPattern {
            param($node)
            if ($node -cne 'show-button') { throw 'Wrong navigation control' }
            $pattern
        }
        if ($script:expandCount -ne 1) { throw 'Navigation was not expanded exactly once' }
    }
    Reject 'missing expansion pattern cannot satisfy navigation' 'must be a collapsed ExpandCollapse control' {
        Expand-InstallerNavigationControl -Control 'show-button' -GetExpansionPattern { $null }
    }
    Reject 'expanded control cannot be expanded again' 'must be a collapsed ExpandCollapse control' {
        $pattern = [pscustomobject]@{ Current = [pscustomobject]@{ ExpandCollapseState = 'Expanded' } }
        $pattern | Add-Member ScriptMethod Expand { throw 'Unexpected expansion' }
        Expand-InstallerNavigationControl -Control 'show-button' -GetExpansionPattern { $pattern }
    }

    # A lost key press may be sent again; a control that never reacts must fail.
    Pass 'a key that works the first time is sent once' {
        $script:keys = 0
        $tries = Invoke-InstallerConfirmedKey -Name 'Consent' -SendKey { $script:keys++ } -TestResult { $script:keys -ge 1 } -FailureMessage 'Not checked' -SecondsPerTry 0
        if ($tries -ne 1 -or $script:keys -ne 1) { throw 'Wrong number of key presses' }
    }
    Pass 'a slow result does not cause a second key press' {
        $script:keys = 0; $script:looks = 0
        $tries = Invoke-InstallerConfirmedKey -Name 'Consent' -SendKey { $script:keys++ } -TestResult { $script:looks++; $script:looks -ge 3 } -FailureMessage 'Not checked'
        if ($tries -ne 1 -or $script:keys -ne 1) { throw 'A second key was sent too early' }
    }
    Pass 'a lost key press is sent again and counted' {
        $script:keys = 0; $script:seen = @()
        $tries = Invoke-InstallerConfirmedKey -Name 'Consent' -SendKey { param($Try) $script:keys++; $script:seen += $Try } -TestResult { $script:keys -ge 2 } -FailureMessage 'Not checked' -SecondsPerTry 0
        if ($tries -ne 2 -or $script:keys -ne 2 -or ($script:seen -join ',') -cne '1,2') { throw 'Wrong number of key presses' }
    }
    $script:keys = 0
    Reject 'a control that never reacts fails after three key presses' '^Not checked \(key presses sent: 3\)$' {
        Invoke-InstallerConfirmedKey -Name 'Consent' -SendKey { $script:keys++ } -TestResult { $false } -FailureMessage 'Not checked' -SecondsPerTry 0
    }
    Pass 'no key press was sent after the third' { if ($script:keys -ne 3) { throw 'Wrong number of key presses' } }
    $script:keys = 0
    Reject 'a refused second key press stops at once' 'refused' {
        Invoke-InstallerConfirmedKey -Name 'Open' -SendKey { param($Try) if ($Try -gt 1) { throw 'refused' }; $script:keys++ } -TestResult { $false } -FailureMessage 'Not opened' -SecondsPerTry 0
    }
    Pass 'the refused key press was not sent' { if ($script:keys -ne 1) { throw 'Wrong number of key presses' } }
    # The installer script runs only at the end of a long run. Find a typing
    # mistake in it now, without running it.
    Pass 'installer scripts have no syntax error' {
        foreach ($name in @('installer-acceptance.ps1', 'installer-navigation.ps1', 'folder-dialog.ps1')) {
            $errors = $null
            $null = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot $name), [ref]$null, [ref]$errors)
            if ($errors.Count -gt 0) { throw "$name line $($errors[0].Extent.StartLineNumber): $($errors[0].Message)" }
        }
    }

    # Same-name UIA labels must never be used as editable inputs or consent checkboxes.
    Pass 'installer selects the writable Business name edit, not its same-named label' {
        $label = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Business name'; ControlType = 'Text'; IsEnabled = $true; IsOffscreen = $false } }
        $hidden = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Business name'; ControlType = 'Edit'; IsEnabled = $true; IsOffscreen = $true } }
        $disabled = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Business name'; ControlType = 'Edit'; IsEnabled = $false; IsOffscreen = $false } }
        $missing = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Business name'; ControlType = 'Edit'; IsEnabled = $true; IsOffscreen = $false }; Pattern = $null }
        $readOnly = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Business name'; ControlType = 'Edit'; IsEnabled = $true; IsOffscreen = $false }; Pattern = [pscustomobject]@{ Current = [pscustomobject]@{ IsReadOnly = $true } } }
        $value = [pscustomobject]@{ Current = [pscustomobject]@{ IsReadOnly = $false; Value = '' } }
        $edit = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Business name'; ControlType = 'Edit'; IsEnabled = $true; IsOffscreen = $false }; Pattern = $value }
        $actual = Wait-InstallerControlPattern -Root 'window' -Name 'Business name' -ControlType 'Edit' -PatternId 'Value' -FindByName { param($root, $name) $label; $hidden; $disabled; $missing; $readOnly; $edit } -GetPattern { param($node, $id) if ($node.Current.ControlType -ne 'Edit' -or $node.Current.IsOffscreen -or -not $node.Current.IsEnabled -or $id -ne 'Value') { throw 'Wrong candidate' }; $node.Pattern } -AcceptPattern { param($pattern) -not $pattern.Current.IsReadOnly } -TimeoutSeconds 0
        if (-not [object]::ReferenceEquals($actual, $value)) { throw 'Wrong writable value pattern' }
    }
    Reject 'a label alone cannot satisfy the installed business name input' 'required enabled visible control and pattern' {
        $label = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Business name'; ControlType = 'Text'; IsEnabled = $true; IsOffscreen = $false } }
        Wait-InstallerControlPattern -Root 'window' -Name 'Business name' -ControlType 'Edit' -PatternId 'Value' -FindByName { $label } -GetPattern { throw 'Label must not be queried for ValuePattern' } -TimeoutSeconds 0
    }
    Reject 'two writable same-name inputs are ambiguous' 'Ambiguous installed control' {
        $edit = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Business name'; ControlType = 'Edit'; IsEnabled = $true; IsOffscreen = $false } }
        Wait-InstallerControlPattern -Root 'window' -Name 'Business name' -ControlType 'Edit' -PatternId 'Value' -FindByName { $edit; $edit } -GetPattern { [pscustomobject]@{ Current = [pscustomobject]@{ IsReadOnly = $false } } } -TimeoutSeconds 0
    }
    Pass 'installer selects the real restore consent checkbox instead of label text' {
        $label = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Consent'; ControlType = 'Text'; IsEnabled = $true; IsOffscreen = $false } }
        $toggle = [pscustomobject]@{ Current = [pscustomobject]@{ ToggleState = 'Off' } }
        $checkbox = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Consent'; ControlType = 'CheckBox'; IsEnabled = $true; IsOffscreen = $false }; Pattern = $toggle }
        $actual = Wait-InstallerControlPattern -Root 'window' -Name 'Consent' -ControlType 'CheckBox' -PatternId 'Toggle' -FindByName { $label; $checkbox } -GetPattern { param($node, $id) if ($id -ne 'Toggle' -or $node.Current.ControlType -ne 'CheckBox') { throw 'Wrong consent control' }; $node.Pattern } -TimeoutSeconds 0
        if (-not [object]::ReferenceEquals($actual, $toggle)) { throw 'Wrong consent pattern' }
    }

    # Restore consent may wrap or be below the viewport.
    Pass 'wrapped offscreen restore consent is selected by normalized name' {
        $box = [pscustomobject]@{ Current = [pscustomobject]@{ Name = ('I understand this opens a separate saved copy.' + [char]10 + 'Keep my current data safe and unchanged.'); IsEnabled = $true; IsOffscreen = $true } }
        $unrelated = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Automatic backup'; IsEnabled = $true } }
        $actual = Select-InstallerRestoreConsent @($unrelated, $box) @() 'I understand this opens a separate saved copy. Keep my current data safe and unchanged.'
        if (-not [object]::ReferenceEquals($actual, $box)) { throw 'Wrong wrapped consent control' }
    }
    Pass 'only the verified preview supplies a unique differently named checkbox' {
        $box = [pscustomobject]@{ Current = [pscustomobject]@{ Name = ''; IsEnabled = $true } }
        $unrelated = [pscustomobject]@{ Current = [pscustomobject]@{ Name = 'Automatic backup'; IsEnabled = $true } }
        $actual = Select-InstallerRestoreConsent @($box, $unrelated) @($box) 'Consent'
        if (-not [object]::ReferenceEquals($actual, $box)) { throw 'Wrong scoped checkbox' }
        if ($null -ne (Select-InstallerRestoreConsent @($unrelated) @() 'Consent')) { throw 'Unrelated checkbox was accepted' }
    }
    Reject 'ambiguous consent in verified preview fails closed' 'Ambiguous checkbox in verified backup details' {
        $box = [pscustomobject]@{ Current = [pscustomobject]@{ Name = ''; IsEnabled = $true } }
        Select-InstallerRestoreConsent @($box, $box) @($box, $box) 'Consent'
    }

    # Exercise the actual entry point on the current owner account. Even forged
    # hosted-runner variables and explicit opt-in must stop before Start-Process.
    $old = @{}
    foreach ($key in @('XL_WINDOWS_ACCEPTANCE_SYNTHETIC', 'GITHUB_ACTIONS', 'RUNNER_ENVIRONMENT')) { $old[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
    $script:launchAttempts = 0
    function Start-Process { $script:launchAttempts++; throw 'TEST FAILURE: process launch reached' }
    try {
        $env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC = '1'; $env:GITHUB_ACTIONS = 'true'; $env:RUNNER_ENVIRONMENT = 'github-hosted'
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
        if (($identity -split '\\')[-1] -match '^xl-billing-qa(?:-[a-z0-9]+)?$|^runneradmin$') {
            $script:checks += [ordered]@{ name = 'actual ordinary-account entry-point refusal'; status = 'SKIP'; reason = 'Current account is disposable/hosted; synthetic owner-identity refusals above still execute.' }
        } else {
            Reject 'actual installer entry point refuses current account before paths or execution' 'BLOCKED: installer lifecycle' {
                & (Join-Path $PSScriptRoot 'installer-acceptance.ps1') -Installer (Join-Path $evidence 'nonexistent-setup.exe') -EvidenceDirectory $evidence -SourceRevision $source -DisposableAccount -PreflightOnly
            }
        }
        if ($script:launchAttempts -ne 0) { throw 'Process launcher was reached' }
    } finally {
        Remove-Item Function:Start-Process
        foreach ($entry in $old.GetEnumerator()) { [Environment]::SetEnvironmentVariable($entry.Key, $entry.Value, 'Process') }
    }
    $report = [ordered]@{ status = 'PASS'; platform = [Environment]::OSVersion.VersionString; tests = $script:checks.Count; passed = @($script:checks | Where-Object { $_.status -eq 'PASS' }).Count; skipped = @($script:checks | Where-Object { $_.status -eq 'SKIP' }).Count; installerExecuted = $false; applicationLaunched = $false; checks = $script:checks; limitations = @('Guard/path/evidence regressions only. No installer lifecycle, SQLite or native GUI acceptance is established.') }
    $report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $evidence 'preflight-tests.json')
    $report | ConvertTo-Json -Depth 6
} catch {
    [ordered]@{ status = 'FAIL'; error = $_.Exception.Message; checks = $script:checks } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $evidence 'preflight-tests.json')
    throw
}
