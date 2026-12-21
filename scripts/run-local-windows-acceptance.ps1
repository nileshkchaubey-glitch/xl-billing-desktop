# Explicitly isolated local native acceptance. Does not install, reset or remove anything.
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][switch]$SyntheticOnly,
    [Parameter(Mandatory = $true)][string]$ApplicationPath,
    [Parameter(Mandatory = $true)][string]$BridgePath,
    # Supported imported-records acceptance, seeded only through the test CLI.
    [switch]$MigrationOnly,
    [switch]$RetiredIpcOnly,
    [switch]$DefaultTemplateOnly,
    [switch]$WorkspaceToolsOnly,
    [switch]$Phase1COnly,
    [switch]$InvoiceLayoutOnly,
    [switch]$KeyboardSaveOnly,
    [switch]$EntryHistoryOnly,
    [switch]$MasterEditingOnly,
    [switch]$PrintFinalOnly,
    [switch]$A5Only,
    [switch]$A5LongOnly,
    [string]$EdgeDriverPath = $env:XL_EDGE_DRIVER,
    [string]$NodePath = 'C:\dev\tools\node-v24.22.0-win-x64\node.exe'
)
$ErrorActionPreference = 'Stop'
if (@($MigrationOnly,$RetiredIpcOnly,$DefaultTemplateOnly,$InvoiceLayoutOnly,$KeyboardSaveOnly,$WorkspaceToolsOnly,$Phase1COnly,$EntryHistoryOnly,$MasterEditingOnly,$PrintFinalOnly).Where({$_}).Count -gt 1) { throw 'Choose one focused acceptance mode' }
if ($DefaultTemplateOnly -and -not $PSBoundParameters.ContainsKey('EdgeDriverPath')) { throw '-DefaultTemplateOnly requires explicit -EdgeDriverPath' }
if ($A5Only -and -not $PrintFinalOnly) { throw '-A5Only requires -PrintFinalOnly' }
if ($A5LongOnly -and (-not $PrintFinalOnly -or -not $A5Only)) { throw '-A5LongOnly requires -PrintFinalOnly -A5Only' }
if (-not $IsWindows) { throw 'Run with PowerShell 7 on actual Windows' }
if (-not $SyntheticOnly) { throw 'Explicit -SyntheticOnly opt-in is mandatory' }
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if ([IO.Path]::GetPathRoot($repoRoot) -ine 'C:\') { throw 'Local acceptance must run on the C: NTFS drive' }
$drive = [IO.DriveInfo]::new('C:\')
if ($drive.DriveFormat -ne 'NTFS') { throw 'C: must be NTFS; no FAT32 test profiles are allowed' }
foreach ($tool in @($ApplicationPath, $BridgePath, $EdgeDriverPath, $NodePath)) {
    if ([string]::IsNullOrWhiteSpace($tool) -or -not [IO.Path]::IsPathFullyQualified($tool) -or -not (Test-Path -LiteralPath $tool -PathType Leaf)) {
        throw "Supply an existing absolute executable path: $tool"
    }
}
$signature = Get-AuthenticodeSignature -LiteralPath $EdgeDriverPath
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft') {
    throw 'Use the verified, Microsoft-signed EdgeDriver matching the installed WebView2 runtime'
}
$nodeVersion = & $NodePath -p 'process.versions.node'
if ($LASTEXITCODE -ne 0 -or [int]($nodeVersion.Split('.')[0]) -lt 24) { throw 'Node 24 or newer is required' }
foreach ($port in @(4444, 9222)) {
    $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port)
    try { $probe.Start() } catch { throw "Loopback port $port is already in use. Close its owner before running acceptance." }
    finally { $probe.Stop() }
}
$runId = '{0}-{1}' -f ([DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss')), ([Guid]::NewGuid().ToString('N'))
$evidence = Join-Path $repoRoot "artifacts\windows-local-$runId"
if ($PrintFinalOnly) { $evidence = Join-Path $repoRoot "artifacts\printing-final\native-$runId" }
$profile = Join-Path $evidence 'synthetic-profile'
New-Item -ItemType Directory -Path $profile | Out-Null
$database = Join-Path $profile 'xl-billing-test-profile.sqlite3'
$bridgeInfo = [Diagnostics.ProcessStartInfo]::new()
$bridgeInfo.FileName = $BridgePath
$bridgeInfo.ArgumentList.Add($database)
$bridgeInfo.UseShellExecute = $false
$bridgeInfo.CreateNoWindow = $true
$bridgeInfo.RedirectStandardInput = $true
$bridgeInfo.RedirectStandardOutput = $true
$bridgeInfo.RedirectStandardError = $true
$bridge = [Diagnostics.Process]::new()
$bridge.StartInfo = $bridgeInfo
$bridgeStarted = $false
try {
    if (-not $bridge.Start()) { throw 'Could not start the synthetic profile initializer' }
    $bridgeStarted = $true
    $bridge.StandardInput.WriteLine('{"id":1,"command":"bootstrap","args":{}}')
    $bridge.StandardInput.WriteLine('{"id":2,"command":"health","args":{}}')
    $bridge.StandardInput.Close()
    $bridgeOutput = $bridge.StandardOutput.ReadToEndAsync()
    $bridgeErrors = $bridge.StandardError.ReadToEndAsync()
    if (-not $bridge.WaitForExit(30000)) { throw 'Synthetic profile initializer timed out' }
    $lines = @($bridgeOutput.GetAwaiter().GetResult().Trim() -split '\r?\n' | ForEach-Object { $_ | ConvertFrom-Json })
    if ($bridge.ExitCode -ne 0 -or $lines.Count -ne 2 -or $lines[0].error -or $lines[1].error) {
        throw "Synthetic initialization failed: $($bridgeErrors.GetAwaiter().GetResult())"
    }
    $state = $lines[0].result
    if ($null -ne $state.business -or $null -ne $state.draft -or $state.parties.Count -ne 0 -or $state.items.Count -ne 0 -or $state.invoices.Count -ne 0) {
        throw 'New profile is not empty; it will never be reset'
    }
    if ($lines[1].result.schemaVersion -ne 14 -or [IO.Path]::GetFullPath($lines[1].result.databasePath) -ine $database) {
        throw 'Initializer opened an unexpected database or schema'
    }
    [IO.File]::WriteAllText((Join-Path $profile 'xl-synthetic-profile.json'), '{"formatVersion":1,"syntheticOnly":true}', [Text.UTF8Encoding]::new($false))
} finally {
    if ($bridgeStarted -and -not $bridge.HasExited) { $bridge.Kill(); $bridge.WaitForExit() }
    $bridge.Dispose()
}
$environmentValues = @{
    XL_WINDOWS_ACCEPTANCE_SYNTHETIC = '1'
    XL_WINDOWS_ACCEPTANCE_BRIDGE = [IO.Path]::GetFullPath($BridgePath)
    XL_NATIVE_PRINT_FINAL_ONLY = $(if ($PrintFinalOnly) { '1' } else { '0' })
    XL_NATIVE_PRINT_A5_ONLY = $(if ($A5Only) { '1' } else { '0' })
    XL_NATIVE_A5_LONG_ONLY = $(if ($A5LongOnly) { '1' } else { '0' })
    XL_NATIVE_ENTRY_HISTORY_ONLY = $(if ($EntryHistoryOnly) { '1' } else { '0' })
    XL_NATIVE_MASTER_EDITING_ONLY = $(if ($MasterEditingOnly) { '1' } else { '0' })
    XL_NATIVE_WORKSPACE_TOOLS_ONLY = $(if ($WorkspaceToolsOnly) { '1' } else { '0' })
    XL_NATIVE_PHASE1C_ONLY = $(if ($Phase1COnly) { '1' } else { '0' })
    XL_NATIVE_MIGRATION_ONLY = $(if ($MigrationOnly) { '1' } else { '0' })
    XL_NATIVE_RETIRED_IPC_ONLY = $(if ($RetiredIpcOnly) { '1' } else { '0' })
    XL_NATIVE_DEFAULT_TEMPLATE_ONLY = $(if ($DefaultTemplateOnly) { '1' } else { '0' })
    XL_NATIVE_INVOICE_LAYOUT_ONLY = $(if ($InvoiceLayoutOnly) { '1' } else { '0' })
    XL_NATIVE_KEYBOARD_SAVE_ONLY = $(if ($KeyboardSaveOnly) { '1' } else { '0' })
    XL_WINDOWS_PROFILE_DIR = $profile
    XL_WINDOWS_EVIDENCE = $evidence
    XL_ACCEPTANCE_NATIVE_PDF = '1'
    XL_EDGE_DRIVER_ATTACH = '1'
    XL_EDGE_DRIVER_DIRECT = '1'
    TAURI_APPLICATION = [IO.Path]::GetFullPath($ApplicationPath)
    TAURI_WEBDRIVER_URL = 'http://127.0.0.1:4444'
    XL_WEBDRIVER_CAPABILITIES = $null
}
$oldEnvironment = @{}
$driver = $null
$driverStarted = $false
$previousLocation = Get-Location
try {
    Set-Location -LiteralPath $repoRoot
    $revision = & git rev-parse HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Cannot identify source revision' }
    $environmentValues['GITHUB_SHA'] = $revision.Trim()
    foreach ($entry in $environmentValues.GetEnumerator()) {
        $oldEnvironment[$entry.Key] = [Environment]::GetEnvironmentVariable($entry.Key, 'Process')
        if ($null -eq $entry.Value) {
            Remove-Item -LiteralPath "Env:$($entry.Key)" -ErrorAction SilentlyContinue
        } else {
            [Environment]::SetEnvironmentVariable($entry.Key, $entry.Value, 'Process')
        }
    }
    $driverInfo = [Diagnostics.ProcessStartInfo]::new()
    $driverInfo.FileName = $EdgeDriverPath
    $driverInfo.ArgumentList.Add('--port=4444')
    $driverInfo.ArgumentList.Add('--verbose')
    $driverInfo.ArgumentList.Add("--log-path=$(Join-Path $evidence 'edgedriver.log')")
    $driverInfo.UseShellExecute = $false
    $driverInfo.CreateNoWindow = $true
    $driver = [Diagnostics.Process]::new()
    $driver.StartInfo = $driverInfo
    if (-not $driver.Start()) { throw 'Could not start the owned EdgeDriver' }
    $driverStarted = $true
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    $ready = $false
    while (-not $ready -and [DateTime]::UtcNow -lt $deadline) {
        if ($driver.HasExited) { throw "Owned EdgeDriver exited with code $($driver.ExitCode)" }
        try { $ready = (Invoke-RestMethod 'http://127.0.0.1:4444/status' -TimeoutSec 2).value.ready -eq $true }
        catch { Start-Sleep -Milliseconds 200 }
    }
    if (-not $ready) { throw 'Owned EdgeDriver did not become ready' }
    @{
        runId = $runId
        sourceRevision = $revision.Trim(); syntheticProfile = $profile; database = $database
        initializedSchemaVersion = $lines[1].result.schemaVersion
        initialDatabaseSha256 = (Get-FileHash -LiteralPath $database -Algorithm SHA256).Hash.ToLowerInvariant()
        defaultTemplateSelection = $(if ($DefaultTemplateOnly) { 'DEFAULT_TEMPLATE_ONLY' } else { $null })
        defaultTemplatePrintScope = $(if ($DefaultTemplateOnly) { 'physical printer NOT_RUN; intercepted window.print() call in real native WebView2; no PDF' } else { $null })
        printFinalPapers = @(if ($A5Only) { 'A5' } elseif ($PrintFinalOnly) { 'A4'; 'A5' })
        a5LongOnly = [bool]$A5LongOnly
        migrationSelection = $(if ($MigrationOnly) { 'SUPPORTED_IMPORTED_RECORDS_ONLY' } else { $null })
        migrationGuiActivation = 'NOT_RUN: explicit harness profile launch; no pointer write'
        bridge = [IO.Path]::GetFullPath($BridgePath); bridgeSha256 = (Get-FileHash -LiteralPath $BridgePath -Algorithm SHA256).Hash.ToLowerInvariant()
        migrationBridgeHarnessSha256 = (Get-FileHash -LiteralPath (Join-Path $repoRoot 'tests\windows\native-migration-bridge.mjs') -Algorithm SHA256).Hash.ToLowerInvariant()
        application = $ApplicationPath; applicationSha256 = (Get-FileHash -LiteralPath $ApplicationPath -Algorithm SHA256).Hash.ToLowerInvariant()
        harnessSha256 = (Get-FileHash -LiteralPath (Join-Path $repoRoot 'tests\windows\native-acceptance.mjs') -Algorithm SHA256).Hash.ToLowerInvariant()
        workspaceToolsHarnessSha256 = (Get-FileHash -LiteralPath (Join-Path $repoRoot 'tests\windows\workspace-tools-acceptance.mjs') -Algorithm SHA256).Hash.ToLowerInvariant()
        entryHistoryHarnessSha256 = (Get-FileHash -LiteralPath (Join-Path $repoRoot 'tests\windows\entry-history-acceptance.mjs') -Algorithm SHA256).Hash.ToLowerInvariant()
        masterEditingHarnessSha256 = (Get-FileHash -LiteralPath (Join-Path $repoRoot 'tests\windows\master-editing-acceptance.mjs') -Algorithm SHA256).Hash.ToLowerInvariant()
        printFinalHarnessSha256 = (Get-FileHash -LiteralPath (Join-Path $repoRoot 'tests\windows\print-final-acceptance.mjs') -Algorithm SHA256).Hash.ToLowerInvariant()
        runnerSha256 = (Get-FileHash -LiteralPath $PSCommandPath -Algorithm SHA256).Hash.ToLowerInvariant()
        edgeDriver = $EdgeDriverPath; edgeDriverSha256 = (Get-FileHash -LiteralPath $EdgeDriverPath -Algorithm SHA256).Hash.ToLowerInvariant()
        edgeDriverSigner = $signature.SignerCertificate.Subject; node = $nodeVersion; availableDiskBytes = $drive.AvailableFreeSpace
    } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $evidence 'local-run-identity.json') -Encoding utf8
    & $NodePath (Join-Path $repoRoot 'tests\windows\native-acceptance.mjs')
    if ($LASTEXITCODE -ne 0) { throw "Native acceptance failed; retained evidence: $evidence" }
    Write-Output "Native acceptance passed. Evidence: $evidence"
} finally {
    # Only the exact process created above is stopped. No process-name searches,
    # owner application shutdowns, profile resets, or artifact deletion occur.
    if ($null -ne $driver) {
        if ($driverStarted -and -not $driver.HasExited) { $driver.Kill(); $driver.WaitForExit() }
        $driver.Dispose()
    }
    foreach ($entry in $oldEnvironment.GetEnumerator()) {
        if ($null -eq $entry.Value) {
            Remove-Item -LiteralPath "Env:$($entry.Key)" -ErrorAction SilentlyContinue
        } else {
            [Environment]::SetEnvironmentVariable($entry.Key, $entry.Value, 'Process')
        }
    }
    Set-Location -LiteralPath $previousLocation.Path
}
