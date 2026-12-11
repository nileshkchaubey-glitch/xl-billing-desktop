# Historical executable-only QA for pre-0.1.14 synthetic-profile shortcuts,
# or for a verified synthetic legacy-import profile.
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][switch]$SyntheticOnly,
    [Parameter(Mandatory = $true)][string]$ApplicationPath,
    [Parameter(Mandatory = $true)][string]$ProfileDirectory,
    [Parameter(Mandatory = $true)][string]$EvidenceDirectory,
    [Parameter(Mandatory = $true)][string]$ExpectedBusinessName,
    [Parameter(Mandatory = $true)][ValidatePattern('^[0-9a-fA-F]{40}$')][string]$SourceRevision,
    [Parameter(Mandatory = $true)][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$ExpectedExecutableSha256
)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'Use PowerShell 7 on actual Windows' }
if (-not $SyntheticOnly) { throw 'Explicit -SyntheticOnly opt-in is required' }
if ([string]::IsNullOrWhiteSpace($ExpectedBusinessName)) { throw 'Expected synthetic business name is required' }

function Assert-AbsoluteLocalPath([string]$Value) {
    if ([string]::IsNullOrWhiteSpace($Value) -or -not [IO.Path]::IsPathFullyQualified($Value) -or $Value.StartsWith('\\')) {
        throw 'Supply an absolute local path; network paths are not accepted'
    }
    return [IO.Path]::GetFullPath($Value)
}
function Assert-RegularEntry([string]$Value, [bool]$Directory) {
    $entry = Get-Item -LiteralPath $Value -Force -ErrorAction Stop
    if (($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $entry.PSIsContainer -ne $Directory) {
        throw "Expected a regular $(if ($Directory) { 'directory' } else { 'file' }), not a link: $Value"
    }
    return $entry
}
function Read-ProfileMarker([string]$Value) {
    $entry = Assert-RegularEntry $Value $false
    if ($entry.Length -gt 4096) { throw 'Profile marker exceeds the supported size' }
    $marker = [IO.File]::ReadAllText($Value, [Text.UTF8Encoding]::new($false, $true)) | ConvertFrom-Json
    if (($marker.formatVersion -isnot [int] -and $marker.formatVersion -isnot [long]) -or $marker.formatVersion -ne 1 -or $marker.syntheticOnly -isnot [bool] -or -not $marker.syntheticOnly) {
        throw 'Only a version-one, explicitly synthetic profile marker is accepted'
    }
    return $marker
}

$application = Assert-AbsoluteLocalPath $ApplicationPath
$profile = Assert-AbsoluteLocalPath $ProfileDirectory
$evidence = Assert-AbsoluteLocalPath $EvidenceDirectory
$null = Assert-RegularEntry $application $false
if ((Get-FileHash -LiteralPath $application -Algorithm SHA256).Hash -ine $ExpectedExecutableSha256) {
    throw 'Application bytes differ from the explicitly identified build'
}
if ([IO.Path]::GetExtension($application) -ine '.exe' -or [IO.Path]::GetFileName($application) -match '(?i)(setup|install|uninstall)') {
    throw 'Select the application executable, never an installer or uninstaller'
}
$null = Assert-RegularEntry $profile $true
$syntheticMarker = Join-Path $profile 'xl-synthetic-profile.json'
$importMarker = Join-Path $profile 'xl-imported-profile.json'
if (Test-Path -LiteralPath $importMarker) {
    $null = Read-ProfileMarker $importMarker
    if (Test-Path -LiteralPath $syntheticMarker) { $null = Read-ProfileMarker $syntheticMarker }
    $profileArgument = '--imported-profile'
} else {
    $null = Read-ProfileMarker $syntheticMarker
    $file = Get-Item -LiteralPath $application
    $version = $file.VersionInfo
    if ([version]::new($version.FileMajorPart, $version.FileMinorPart, $version.FileBuildPart) -ge [version]'0.1.14') {
        throw 'Production recovery on 0.1.14 and later uses the ordinary shortcut and the GUI. Use tests/windows/installer-acceptance.ps1 from a clean disposable QA account.'
    }
    $profileArgument = '--synthetic-profile'
}
$database = Join-Path $profile 'xl-billing-test-profile.sqlite3'
$null = Assert-RegularEntry $database $false
if (Test-Path -LiteralPath $evidence) {
    $null = Assert-RegularEntry $evidence $true
} else {
    $parent = Split-Path -Parent $evidence
    $null = Assert-RegularEntry $parent $true
    New-Item -ItemType Directory -Path $evidence | Out-Null
}
$resultPath = Join-Path $evidence ("owner-launch-" + [Guid]::NewGuid().ToString('N') + '.json')
$result = [ordered]@{
    startedAt = [DateTime]::UtcNow.ToString('o')
    sourceRevision = $SourceRevision.ToLowerInvariant()
    sourceIdentity = 'Caller-supplied build revision paired with an explicitly checked executable hash'
    platform = [Environment]::OSVersion.VersionString
    powershell = $PSVersionTable.PSVersion.ToString()
    executable = $application
    executableSha256 = (Get-FileHash -LiteralPath $application -Algorithm SHA256).Hash.ToLowerInvariant()
    profileDirectory = $profile
    expectedDatabasePath = $database
    expectedBusinessName = $ExpectedBusinessName
    syntheticOnly = $true
    launchArguments = @($profileArgument, $profile)
    installerLifecycle = 'NOT_RUN: no installer, uninstaller, shortcuts, or registry changes'
    launches = @()
    limitations = @(
        'Verifies this executable and explicit synthetic profile only; installation, upgrade, shortcuts, registry registration, and uninstallation were not exercised.'
        'A standalone executable or extracted installer payload launch does not establish installed-app lifecycle behavior.'
        'System print dialogs, physical printers, operating-system display scaling, and owner security prompts remain separate acceptance checks.'
    )
    status = 'PENDING'
}

try {
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    . (Join-Path $PSScriptRoot '../tests/windows/installer-navigation.ps1')
    $settingsCondition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, 'Settings'
    )
    $healthCondition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, 'Check database health'
    )
    $pathCondition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, $database
    )
    for ($attempt = 1; $attempt -le 2; $attempt++) {
        $app = [Diagnostics.Process]::new()
        $info = [Diagnostics.ProcessStartInfo]::new()
        $info.FileName = $application
        $info.ArgumentList.Add($profileArgument)
        $info.ArgumentList.Add($profile)
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.WorkingDirectory = Split-Path -Parent $application
        $app.StartInfo = $info
        $started = $false
        $launch = [ordered]@{
            attempt = $attempt
            startedAt = [DateTime]::UtcNow.ToString('o')
            status = 'PENDING'
            executable = $application
            explicitSyntheticProfile = $profile
        }
        $result.launches += $launch
        try {
            # Recheck the selected marker and existing database before every
            # launch. Missing files are an error, never a request to initialize.
            $null = Assert-RegularEntry $profile $true
            if ($profileArgument -eq '--imported-profile') {
                $null = Read-ProfileMarker $importMarker
                if (Test-Path -LiteralPath $syntheticMarker) { $null = Read-ProfileMarker $syntheticMarker }
            } else {
                $null = Read-ProfileMarker $syntheticMarker
                if (Test-Path -LiteralPath $importMarker) { $null = Read-ProfileMarker $importMarker }
            }
            $null = Assert-RegularEntry $database $false
            if ((Get-FileHash -LiteralPath $application -Algorithm SHA256).Hash.ToLowerInvariant() -ne $result.executableSha256) {
                throw 'Application bytes changed during verification'
            }
            if (-not $app.Start()) { throw 'Could not start the owned application process' }
            $started = $true
            $launch.processId = $app.Id
            $deadline = [DateTime]::UtcNow.AddSeconds(30)
            do {
                Start-Sleep -Milliseconds 200
                $app.Refresh()
                if ($app.HasExited) { throw "Application exited during launch: $($app.ExitCode)" }
            } while ($app.MainWindowHandle -eq 0 -and [DateTime]::UtcNow -lt $deadline)
            if ($app.MainWindowHandle -eq 0) { throw 'Owned application did not expose a native window' }
            $root = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
            if ($root.Current.ProcessId -ne $app.Id) { throw 'Native window belongs to a different process' }
            if ($app.MainWindowTitle -notlike '*XL Billing*') { throw 'Unexpected native application title' }
            $launch.title = $app.MainWindowTitle
            $launch.businessNavigation = Wait-InstallerRestoredBusiness -ExpectedBusiness $ExpectedBusinessName -FindVisible {
                param($Name, $RequireEnabled)
                $app.Refresh()
                if ($app.HasExited) { throw 'Owned application exited before rendering restored records' }
                $currentRoot = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
                if ($currentRoot.Current.ProcessId -ne $app.Id) { throw 'Native window belongs to a different process' }
                $condition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, [string]$Name)
                foreach ($node in $currentRoot.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
                    if ($node.Current.IsOffscreen) { continue }
                    if ($RequireEnabled -and (-not $node.Current.IsEnabled -or $node.Current.ControlType -ne [System.Windows.Automation.ControlType]::Button)) { continue }
                    return $node
                }
            } -InvokeNavigation {
                param($Control)
                Expand-InstallerNavigationControl -Control $Control
            }
            $root = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
            $launch.restoredBusinessVisible = $true
            $settings = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $settingsCondition)
            if ($null -eq $settings) { throw 'Owned Settings navigation is not accessible' }
            $settings.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
            $diagnosticCondition = [System.Windows.Automation.PropertyCondition]::new(
                [System.Windows.Automation.AutomationElement]::NameProperty, 'Diagnostics'
            )
            $deadline = [DateTime]::UtcNow.AddSeconds(15)
            do {
                $diagnostics = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $diagnosticCondition)
                if ($null -eq $diagnostics) { Start-Sleep -Milliseconds 200 }
            } while ($null -eq $diagnostics -and [DateTime]::UtcNow -lt $deadline)
            if ($null -eq $diagnostics) { throw 'Owned database diagnostics are not accessible' }
            $diagnostics.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
            $deadline = [DateTime]::UtcNow.AddSeconds(15)
            do {
                $healthButton = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $healthCondition)
                if ($null -eq $healthButton) { Start-Sleep -Milliseconds 200 }
            } while ($null -eq $healthButton -and [DateTime]::UtcNow -lt $deadline)
            if ($null -eq $healthButton) { throw 'Owned database-health control is not accessible' }
            $healthButton.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
            $deadline = [DateTime]::UtcNow.AddSeconds(15)
            do {
                $pathNode = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $pathCondition)
                if ($null -eq $pathNode) { Start-Sleep -Milliseconds 200 }
            } while ($null -eq $pathNode -and [DateTime]::UtcNow -lt $deadline)
            if ($null -eq $pathNode) { throw 'Native health did not identify the exact selected synthetic database path' }
            $launch.healthDatabasePath = $database
            if (-not $app.CloseMainWindow()) { throw 'Owned application refused normal native close' }
            if (-not $app.WaitForExit(15000)) { throw 'Owned application did not exit normally within 15 seconds' }
            $launch.exitCode = $app.ExitCode
            if ($app.ExitCode -ne 0) { throw "Owned application closed with exit code $($app.ExitCode)" }
            $launch.exitedAt = [DateTime]::UtcNow.ToString('o')
            $launch.forcedCleanup = $false
            $launch.status = 'PASS'
        } catch {
            $launch.status = 'FAIL'
            $launch.error = $_.Exception.Message
            throw
        } finally {
            # The process object is the exact application started above. A
            # forced cleanup follows failure and can never establish a PASS.
            if ($started -and -not $app.HasExited) {
                $launch.forcedCleanup = $true
                $app.Kill()
                $app.WaitForExit()
            }
            $app.Dispose()
        }
    }
    $result.status = 'PASS'
} catch {
    $result.status = 'FAIL'
    $result.error = $_.Exception.Message
    throw
} finally {
    $result.finishedAt = [DateTime]::UtcNow.ToString('o')
    $json = $result | ConvertTo-Json -Depth 8
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes($json + [Environment]::NewLine)
    $file = [IO.File]::Open($resultPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try { $file.Write($bytes, 0, $bytes.Length); $file.Flush($true) }
    finally { $file.Dispose() }
    Write-Output $json
    Write-Output "Evidence: $resultPath"
}
