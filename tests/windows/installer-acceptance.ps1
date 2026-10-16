# Run only on the disposable Windows CI runner, after native GUI acceptance.
param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [Parameter(Mandatory = $true)][string]$EvidenceDirectory
)
$ErrorActionPreference = 'Stop'
if ($env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC -ne '1') { throw 'Synthetic-only opt-in is required' }
$installerPath = (Resolve-Path $Installer).Path
New-Item -ItemType Directory -Force $EvidenceDirectory | Out-Null
$evidencePath = (Resolve-Path $EvidenceDirectory).Path
$installDirectory = Join-Path $env:RUNNER_TEMP ("xl-beta-install-" + [guid]::NewGuid().ToString('N'))
if (Test-Path $installDirectory) { throw 'Installer test destination already exists' }
$result = [ordered]@{
  sourceRevision = $env:GITHUB_SHA
  platform = [System.Environment]::OSVersion.VersionString
  installer = $installerPath
  installerSha256 = (Get-FileHash $installerPath -Algorithm SHA256).Hash.ToLowerInvariant()
  installedDirectory = $installDirectory
  syntheticOnly = $true
  launches = @()
  checks = @()
  limitations = @('Unsigned beta; endpoint protection and owner-device approval remain open.', 'System print dialog and physical printer are owner checks.')
}
try {
  # Tauri patches the executable's bundle-type marker for NSIS, then restores
  # the standalone file. Verify the installed bytes against the exact archive
  # payload rather than incorrectly requiring equality with the standalone.
  $payloadDirectory = Join-Path $env:RUNNER_TEMP ("xl-beta-payload-" + [guid]::NewGuid().ToString('N'))
  $sevenZip = Join-Path $env:ProgramFiles '7-Zip/7z.exe'
  if (-not (Test-Path $sevenZip)) { $sevenZip = (Get-Command 7z -ErrorAction Stop).Source }
  & $sevenZip x -y "-o$payloadDirectory" $installerPath | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Cannot independently extract the NSIS payload' }
  $payloads = @(Get-ChildItem $payloadDirectory -Recurse -File -Filter 'xl-billing-desktop.exe')
  if ($payloads.Count -ne 1) { throw 'Installer must contain exactly one billing application payload' }
  $result.payloadExecutableSha256 = (Get-FileHash $payloads[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  $result.standaloneExecutableSha256 = (Get-FileHash 'apps/desktop/src-tauri/target/release/xl-billing-desktop.exe' -Algorithm SHA256).Hash.ToLowerInvariant()
  # /D must be the last NSIS option. Build-time WebView installation mode is
  # skip: the application requires the installed Microsoft WebView2 runtime.
  $setup = Start-Process -FilePath $installerPath -ArgumentList "/S /D=$installDirectory" -Wait -PassThru
  if ($setup.ExitCode -ne 0) { throw "Installer failed with exit $($setup.ExitCode)" }
  $exe = Join-Path $installDirectory 'xl-billing-desktop.exe'
  if (-not (Test-Path $exe)) { throw 'Installed executable is missing' }
  $result.checks += 'PASS: per-user NSIS silent install into new disposable destination'
  $result.installedExecutableSha256 = (Get-FileHash $exe -Algorithm SHA256).Hash.ToLowerInvariant()
  $result.payloadExecutableMatches = $result.installedExecutableSha256 -eq $result.payloadExecutableSha256
  if (-not $result.payloadExecutableMatches) { throw 'Installed executable differs from its exact NSIS payload' }
  $installedText = [System.Text.Encoding]::ASCII.GetString([System.IO.File]::ReadAllBytes($exe))
  foreach ($forbidden in @('acceptance_print_to_pdf', '--remote-debugging-port=9222', '/__test/command')) {
    if ($installedText.Contains($forbidden)) { throw "Installed owner executable includes forbidden acceptance feature: $forbidden" }
  }
  $nativeResults = Get-Content (Join-Path $evidencePath 'results.json') -Raw | ConvertFrom-Json
  $restoredProfile = $nativeResults.restoreProfileDirectory
  if (-not $restoredProfile -or -not (Test-Path (Join-Path $restoredProfile 'xl-synthetic-profile.json'))) {
    throw 'Native backup/restore must provide a verified disposable restore profile for installed-app testing'
  }
  $result.restoredProfileDirectory = $restoredProfile
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
  $businessCondition = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::NameProperty,
    [string]$nativeResults.restoreExpected.businessName
  )
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    $startedAt = [DateTime]::UtcNow.ToString('o')
    $app = Start-Process -FilePath $exe -ArgumentList @('--synthetic-profile', "`"$restoredProfile`"") -PassThru
    try {
      $deadline = [DateTime]::UtcNow.AddSeconds(30)
      do {
        Start-Sleep -Milliseconds 200
        $app.Refresh()
        if ($app.HasExited) { throw "Installed application exited during launch: $($app.ExitCode)" }
      } while ($app.MainWindowHandle -eq 0 -and [DateTime]::UtcNow -lt $deadline)
      if ($app.MainWindowHandle -eq 0) { throw 'Installed application did not expose a native window' }
      $title = $app.MainWindowTitle
      if ($title -notlike '*XL Billing*') { throw "Unexpected installed application title: $title" }
      # Require actual rendered restored data through Windows accessibility,
      # without adding an owner-build debug endpoint or using a browser bridge.
      $deadline = [DateTime]::UtcNow.AddSeconds(30)
      $restoredBusinessVisible = $false
      do {
        $root = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
        $businessNode = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $businessCondition)
        $restoredBusinessVisible = $null -ne $businessNode
        if (-not $restoredBusinessVisible) { Start-Sleep -Milliseconds 200 }
      } while (-not $restoredBusinessVisible -and [DateTime]::UtcNow -lt $deadline)
      if (-not $restoredBusinessVisible) { throw 'Installed owner executable did not render the restored business through Windows accessibility' }
      $settingsCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, 'Settings')
      $settings = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $settingsCondition)
      if ($null -eq $settings) { throw 'Installed Settings navigation is not accessible' }
      $settings.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      $healthCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, 'Check database health')
      $deadline = [DateTime]::UtcNow.AddSeconds(15)
      do {
        $healthButton = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $healthCondition)
        if ($null -eq $healthButton) { Start-Sleep -Milliseconds 200 }
      } while ($null -eq $healthButton -and [DateTime]::UtcNow -lt $deadline)
      if ($null -eq $healthButton) { throw 'Installed database health control is not accessible' }
      $healthButton.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      $expectedDatabase = Join-Path $restoredProfile 'xl-billing-test-profile.sqlite3'
      $pathCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $expectedDatabase)
      $deadline = [DateTime]::UtcNow.AddSeconds(15)
      do {
        $pathNode = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $pathCondition)
        if ($null -eq $pathNode) { Start-Sleep -Milliseconds 200 }
      } while ($null -eq $pathNode -and [DateTime]::UtcNow -lt $deadline)
      if ($null -eq $pathNode) { throw 'Installed application health did not identify the restored database path' }
      # This invokes the normal native close listener; no forced termination can
      # satisfy the launch/restart acceptance assertion.
      if (-not $app.CloseMainWindow()) { throw 'Installed application refused native close' }
      if (-not $app.WaitForExit(15000)) { throw 'Installed application did not exit cleanly' }
      if ($app.ExitCode -ne 0) { throw "Installed application exited with $($app.ExitCode)" }
      $result.launches += [ordered]@{ attempt = $attempt; processId = $app.Id; startedAt = $startedAt; exitedAt = [DateTime]::UtcNow.ToString('o'); title = $title; restoredBusinessVisible = $restoredBusinessVisible; healthDatabasePath = $expectedDatabase; exitCode = $app.ExitCode; executable = $exe }
    } finally {
      # Cleanup only after the assertion; forced cleanup never yields a PASS.
      if (-not $app.HasExited) { Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue }
    }
  }
  $result.checks += 'PASS: installed owner executable opens verified restored profile, closes normally and restarts twice'
  $restoredDatabase = Join-Path $restoredProfile 'xl-billing-test-profile.sqlite3'
  $result.databaseSha256BeforeUninstall = (Get-FileHash $restoredDatabase -Algorithm SHA256).Hash.ToLowerInvariant()
  $uninstaller = Join-Path $installDirectory 'uninstall.exe'
  if (-not (Test-Path $uninstaller)) { throw 'Uninstaller is missing' }
  $uninstall = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
  if ($uninstall.ExitCode -ne 0) { throw "Uninstaller failed with $($uninstall.ExitCode)" }
  $deadline = [DateTime]::UtcNow.AddSeconds(15)
  while ((Test-Path $exe) -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 200 }
  if (Test-Path $exe) { throw 'Uninstaller left the installed executable' }
  if (-not (Test-Path $restoredDatabase)) { throw 'Uninstall removed the disposable restored database' }
  $result.databaseSha256AfterUninstall = (Get-FileHash $restoredDatabase -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($result.databaseSha256BeforeUninstall -ne $result.databaseSha256AfterUninstall) { throw 'Uninstall changed the restored synthetic database contents' }
  $result.checks += 'PASS: uninstall removes installed executable and preserves restored synthetic database bytes'
  $result.status = 'PASS'
} catch {
  $result.status = 'FAIL'
  $result.error = $_.Exception.Message
  throw
} finally {
  $result.finishedAt = [DateTime]::UtcNow.ToString('o')
  $json = $result | ConvertTo-Json -Depth 8
  $json | Set-Content (Join-Path $evidencePath 'installer-results.json')
  Write-Output $json
}
