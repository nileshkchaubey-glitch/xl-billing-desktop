# Run only in an explicitly disposable Windows account/VM, after native GUI acceptance.
param(
  [Parameter(Mandatory = $true)][string]$Installer,
  [Parameter(Mandatory = $true)][string]$EvidenceDirectory,
  [string]$SourceRevision = $env:GITHUB_SHA,
  [switch]$DisposableAccount,
  [switch]$PreflightOnly
)
function Wait-InstallerAutomationName($Root, [string]$Name, [switch]$RequireEnabled) {
  $condition = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::NameProperty, $Name
  )
  $deadline = [DateTime]::UtcNow.AddSeconds(15)
  do {
    $element = $Root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
    if ($null -ne $element -and (-not $RequireEnabled -or $element.Current.IsEnabled)) { return $element }
    Start-Sleep -Milliseconds 200
  } while ([DateTime]::UtcNow -lt $deadline)
  throw "Installed application did not show: $Name"
}
# The semantic label can also name a non-edit element in the WebView2 tree.
# Require exactly one visible, enabled, writable edit before entering test data.
function Wait-InstallerWritableEdit($Root, [string]$Name) {
  $condition = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::NameProperty, $Name
  )
  $deadline = [DateTime]::UtcNow.AddSeconds(15)
  do {
    $eligible = @()
    $diagnostics = @()
    foreach ($element in $Root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
      try {
        $current = $element.Current
        $pattern = $null
        $hasValue = $element.TryGetCurrentPattern(
          [System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern
        )
        $isWritable = $hasValue -and -not $pattern.Current.IsReadOnly
        $diagnostics += ('type={0}, id={1}, enabled={2}, offscreen={3}, valuePattern={4}, writable={5}' -f
          $current.ControlType.ProgrammaticName, $current.AutomationId, $current.IsEnabled,
          $current.IsOffscreen, $hasValue, $isWritable)
        if ($current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and
            $current.IsEnabled -and -not $current.IsOffscreen -and $isWritable) {
          $eligible += $pattern
        }
      } catch [System.Windows.Automation.ElementNotAvailableException] {
        $diagnostics += 'UI element changed during inspection'
      }
    }
    if ($eligible.Count -eq 1) { return $eligible[0] }
    Start-Sleep -Milliseconds 200
  } while ([DateTime]::UtcNow -lt $deadline)
  throw "Expected one writable installed-app Edit named '${Name}', found $($eligible.Count). Candidates: $($diagnostics -join '; ')"
}

function Invoke-InstallerControl($Root, [string]$Name) {
  $control = Wait-InstallerAutomationName $Root $Name -RequireEnabled
  $control.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
}

function Assert-InstallerProfileRefusal([string]$Executable, [string]$RawDirectory, [string]$EvidencePath) {
  $rawDb = Join-Path $RawDirectory 'xl-billing-test-profile.sqlite3'
  $originalHash = (Get-FileHash -LiteralPath $rawDb -Algorithm SHA256).Hash
  $originalNames = (Get-ChildItem -LiteralPath $RawDirectory -Force).Name -join '|'
  $cases = @(
    @{ name = 'raw'; arguments = @('--synthetic-profile', $RawDirectory); error = 'Synthetic profile launch is unavailable' },
    @{ name = 'missing'; arguments = @('--synthetic-profile'); error = 'requires an absolute profile directory' },
    @{ name = 'inline'; arguments = @("--synthetic-profile=$RawDirectory"); error = 'followed by an absolute directory' },
    @{ name = 'duplicate'; arguments = @('--imported-profile', $RawDirectory, '--synthetic-profile', $RawDirectory); error = 'only once' }
  )
  foreach ($case in $cases) {
    $info = [Diagnostics.ProcessStartInfo]::new($Executable)
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardError = $true
    foreach ($argument in $case.arguments) { $info.ArgumentList.Add($argument) }
    $app = [Diagnostics.Process]::Start($info)
    try {
      $stderr = $app.StandardError.ReadToEndAsync()
      if (-not $app.WaitForExit(10000)) { throw "Profile argument did not fail closed: $($case.name)" }
      $message = $stderr.GetAwaiter().GetResult()
      $message | Set-Content -LiteralPath (Join-Path $EvidencePath "profile-refusal-$($case.name).log")
      if ($app.ExitCode -ne 2 -or -not $message.Contains($case.error)) {
        throw "Unexpected profile argument refusal: $($case.name) (exit $($app.ExitCode))"
      }
    } finally {
      if (-not $app.HasExited) { $app.Kill(); $app.WaitForExit() }
      $app.Dispose()
    }
    if ((Get-FileHash -LiteralPath $rawDb -Algorithm SHA256).Hash -ne $originalHash -or
        ((Get-ChildItem -LiteralPath $RawDirectory -Force).Name -join '|') -cne $originalNames) {
      throw "Raw fixture was changed by refused launch: $($case.name)"
    }
    if (Test-InstallerDefaultWorkspace -RoamingDirectory $roamingWorkspace -LocalDirectory $localWorkspace) {
      throw "Refused launch wrote to an ordinary app-data path: $($case.name)"
    }
  }
  return $cases.name
}
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'Use PowerShell 7 on actual Windows' }
if ($env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC -ne '1') { throw 'Synthetic-only opt-in is required' }
. (Join-Path $PSScriptRoot 'installer-preflight.ps1')
$isolation = Assert-InstallerAccount -IdentityName ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -DisposableAccount ([bool]$DisposableAccount) -GithubActions $env:GITHUB_ACTIONS -RunnerEnvironment $env:RUNNER_ENVIRONMENT
$registrations = @(Get-InstallerRegistrations)
$localAppData = [Environment]::GetFolderPath('LocalApplicationData')
$roamingAppData = [Environment]::GetFolderPath('ApplicationData')
$roamingWorkspace = Join-Path $roamingAppData 'in.xlbilling.desktop.preview'
$localWorkspace = Join-Path $localAppData 'in.xlbilling.desktop.preview'
# Registration refusal remains first; only unregistered disposable accounts
# need the read-only cache-versus-workspace classification.
$defaultProfileExists = $false
if ($registrations.Count -eq 0) {
    $defaultProfileExists = Test-InstallerDefaultWorkspace -RoamingDirectory $roamingWorkspace -LocalDirectory $localWorkspace
}
Assert-InstallerCleanAccount -ExistingRegistrations $registrations -DefaultProfileExists $defaultProfileExists
$installerPath = Resolve-InstallerRegularPath ([IO.Path]::GetFullPath($Installer)) $false
$evidencePath = Resolve-InstallerRegularPath ([IO.Path]::GetFullPath($EvidenceDirectory)) $true
$nativeResults = Read-InstallerNativeEvidence $evidencePath $SourceRevision
$backupDirectory = [IO.Path]::GetFullPath($nativeResults.restoreBackupDirectory)
$backupDb = Join-Path $backupDirectory 'xl-billing-test-profile.sqlite3'
$backupManifest = Join-Path $backupDirectory 'manifest.json'
$backupManifestHash = (Get-FileHash -LiteralPath $backupManifest -Algorithm SHA256).Hash
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Programs')) 'XL Billing/XL Billing.lnk'
if (Test-Path -LiteralPath $shortcutPath) { throw 'BLOCKED: an existing XL Billing shortcut must be preserved' }
$temporaryRoot = Resolve-InstallerRegularPath $(if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { [IO.Path]::GetTempPath() }) $true
$sevenZip = Join-Path $env:ProgramFiles '7-Zip/7z.exe'
if (-not (Test-Path -LiteralPath $sevenZip)) { $sevenZip = (Get-Command 7z -ErrorAction Stop).Source }
$sevenZip = Resolve-InstallerRegularPath $sevenZip $false
if ($PreflightOnly) {
  [ordered]@{ status = 'PREFLIGHT_ONLY'; isolation = $isolation; sourceRevision = $SourceRevision; installerExecuted = $false; limitations = @('No installation, shortcut, upgrade, uninstall or application launch was tested.') } | ConvertTo-Json
  return
}
$installDirectory = Join-Path $temporaryRoot ("xl-beta-install-" + [guid]::NewGuid().ToString('N'))
if (Test-Path $installDirectory) { throw 'Installer test destination already exists' }
$result = [ordered]@{
  sourceRevision = $SourceRevision
  isolation = $isolation
  platform = [System.Environment]::OSVersion.VersionString
  installer = $installerPath
  installerSha256 = (Get-FileHash $installerPath -Algorithm SHA256).Hash.ToLowerInvariant()
  installedDirectory = $installDirectory
  syntheticOnly = $true
  launches = @()
  checks = @()
  limitations = @('Unsigned beta; endpoint protection and owner-device approval remain open.', 'System print dialog and physical printer are owner checks.', 'Higher-version upgrade, reinstall and GUI legacy import require separate checks.')
}
try {
  # Tauri patches the executable's bundle-type marker for NSIS, then restores
  # the standalone file. Verify the installed bytes against the exact archive
  # payload rather than incorrectly requiring equality with the standalone.
  $payloadDirectory = Join-Path $temporaryRoot ("xl-beta-payload-" + [guid]::NewGuid().ToString('N'))
  & $sevenZip x -y "-o$payloadDirectory" $installerPath | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Cannot independently extract the NSIS payload' }
  $payloads = @(Get-ChildItem $payloadDirectory -Recurse -File -Filter 'xl-billing-desktop.exe')
  if ($payloads.Count -ne 1) { throw 'Installer must contain exactly one billing application payload' }
  $result.payloadExecutableSha256 = (Get-FileHash $payloads[0].FullName -Algorithm SHA256).Hash.ToLowerInvariant()
  # /D must be the last NSIS option. Build-time WebView installation mode is
  # skip: the application requires the installed Microsoft WebView2 runtime.
  $setup = Start-Process -FilePath $installerPath -ArgumentList "/S /D=$installDirectory" -WindowStyle Hidden -Wait -PassThru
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
  $raw = Join-Path $payloadDirectory 'raw-refusal-only'
  New-Item -ItemType Directory -Path $raw | Out-Null
  Copy-Item -LiteralPath $backupDb -Destination $raw
  [IO.File]::WriteAllText((Join-Path $raw 'xl-synthetic-profile.json'), '{"formatVersion":1,"syntheticOnly":true}')
  $result.refusedProfileArgs = @(Assert-InstallerProfileRefusal $exe $raw $evidencePath)
  $result.checks += 'PASS: explicit fixture and malformed profile arguments exited before changing the fixture or ordinary app-data paths'
  $null = Resolve-InstallerRegularPath $shortcutPath $false
  $shell = New-Object -ComObject WScript.Shell
  $shortcut = $shell.CreateShortcut($shortcutPath)
  if ($shortcut.TargetPath -ine $exe -or $shortcut.Arguments -ne '') { throw 'Installed shortcut must target the installed executable without arguments' }
  $result.shortcut = $shortcutPath
  $defaultDb = Join-Path $roamingWorkspace 'xl-billing-test-profile.sqlite3'
  $pointerPath = Join-Path $roamingWorkspace 'xl-active-profile.json'
  $expectedBusiness = [string]$nativeResults.restoreExpected.businessName
  $originalBusiness = 'Synthetic Installer Original ' + [guid]::NewGuid().ToString('N')
  $expectedDatabase = $null
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
  . (Join-Path $PSScriptRoot 'installer-navigation.ps1')
  for ($attempt = 1; $attempt -le 2; $attempt++) {
    $startedAt = [DateTime]::UtcNow.ToString('o')
    $app = Start-Process -FilePath $shortcutPath -PassThru
    if ($null -eq $app) { throw 'Normal installed shortcut did not return an owned application process' }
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
      if ($app.Path -ine $exe) { throw 'Shortcut started an unexpected executable' }
      $root = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
      if ($attempt -eq 1) {
        $null = Wait-InstallerAutomationName $root 'Set up your business'
        $businessName = Wait-InstallerWritableEdit $root 'Business name'
        $businessName.SetValue($originalBusiness)
        Invoke-InstallerControl $root 'Save business & start'
      }
      # Require actual rendered restored data through Windows accessibility,
      # without adding an owner-build debug endpoint or using a browser bridge.
      # New Sale defaults to Focus Mode; expand its ordinary navigation
      # through UI Automation before checking the exact restored business.
      $findVisible = {
        param($Name, $RequireEnabled)
        $app.Refresh()
        if ($app.HasExited) { throw "Installed application exited during launch: $($app.ExitCode)" }
        $currentRoot = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
        $condition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, [string]$Name)
        foreach ($node in $currentRoot.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) {
          if ($node.Current.IsOffscreen) { continue }
          if ($RequireEnabled -and (-not $node.Current.IsEnabled -or $node.Current.ControlType -ne [System.Windows.Automation.ControlType]::Button)) { continue }
          return $node
        }
      }
      $expandNavigation = {
        param($Control)
        Expand-InstallerNavigationControl -Control $Control
      }
      if ($attempt -eq 1) {
        $null = Wait-InstallerRestoredBusiness -ExpectedBusiness $originalBusiness -FindVisible $findVisible -InvokeNavigation $expandNavigation
        $null = Resolve-InstallerRegularPath $defaultDb $false
        if (Test-Path -LiteralPath $pointerPath) { throw 'Clean shortcut unexpectedly selected another workspace' }
        Invoke-InstallerControl $root 'Settings'
        Invoke-InstallerControl $root 'Choose Backup'
        & (Join-Path $PSScriptRoot 'folder-dialog.ps1') -OwnedProcessId $app.Id -DialogTitle 'Choose existing XL Billing backup' -FolderPath $backupDirectory -ScreenshotPath (Join-Path $evidencePath 'installed-restore-picker.png') | Out-Null
        $null = Wait-InstallerAutomationName $root 'Backup is ready to restore'
        $null = Wait-InstallerAutomationName $root $expectedBusiness
        $confirm = Wait-InstallerAutomationName $root 'I understand this opens a separate saved copy. Keep my current data safe and unchanged.' -RequireEnabled
        $confirm.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Toggle()
        Invoke-InstallerControl $root 'Restore Backup'
        $null = Wait-InstallerAutomationName $root 'Your backup is restored'
        Invoke-InstallerControl $root 'Open Restored Data'
        # The backup preview can already display the restored business name.
        # Opening is async; Rust publishes this pointer only on successful selection.
        $activationDeadline = [DateTime]::UtcNow.AddSeconds(45)
        while (-not (Test-Path -LiteralPath $pointerPath) -and [DateTime]::UtcNow -lt $activationDeadline) {
          Start-Sleep -Milliseconds 200
          $app.Refresh()
          if ($app.HasExited) { throw 'Installed app exited while opening restored workspace' }
        }
        if (-not (Test-Path -LiteralPath $pointerPath)) {
          $visible = @()
          foreach ($control in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)) {
            try {
              $node = $control.Current
              if (-not $node.IsOffscreen -and $node.Name -match 'fail|error|not opened|unchanged|could not|opening your restored|try again') {
                $visible += $node.Name
              }
            } catch [System.Windows.Automation.ElementNotAvailableException] { }
          }
          throw "Restored selection pointer not published after 45s. Visible status: $(($visible | Select-Object -Unique -First 10) -join '; ')"
        }
        $null = Resolve-InstallerRegularPath $pointerPath $false
      }
      # The pointer can exist before the renderer replaces the restore screen.
      # Never let the backup preview satisfy the live business identity check.
      $readinessDeadline = [DateTime]::UtcNow.AddSeconds(35)
      $ready = $false
      do {
        try {
          $previewVisible = ($null -ne (& $findVisible 'Backup is ready to restore' $false)) -or
            ($null -ne (& $findVisible 'Your backup is restored' $false))
          $canNavigate = ($null -ne (& $findVisible 'Settings' $false)) -or
            ($null -ne (& $findVisible 'Show navigation' $true))
          $ready = (-not $previewVisible) -and $canNavigate
        } catch [System.Windows.Automation.ElementNotAvailableException] {
          $ready = $false
        }
        if (-not $ready) { Start-Sleep -Milliseconds 200 }
      } until ($ready -or [DateTime]::UtcNow -ge $readinessDeadline)
      if (-not $ready) { throw 'Restored renderer never exposed normal navigation after the restore preview closed' }
      $businessNavigation = Wait-InstallerRestoredBusiness -ExpectedBusiness $expectedBusiness -FindVisible $findVisible -InvokeNavigation $expandNavigation
      $restoredBusinessVisible = $true
      $null = Resolve-InstallerRegularPath $pointerPath $false
      $pointer = Get-Content -LiteralPath $pointerPath -Raw | ConvertFrom-Json
      $selectedDirectory = [string]$pointer.directory
      if ($selectedDirectory.StartsWith('\\?\')) { $selectedDirectory = $selectedDirectory.Substring(4) }
      $restoredDirectory = Resolve-InstallerRegularPath $selectedDirectory $true
      $container = Join-Path $roamingWorkspace 'restored-workspaces'
      if ($pointer.formatVersion -ne 2 -or (Split-Path -Parent $restoredDirectory) -ine $container) {
        throw 'GUI did not publish a version-two pointer to an isolated restored copy'
      }
      $markerPath = Resolve-InstallerRegularPath (Join-Path $restoredDirectory 'xl-restored-profile.json') $false
      $marker = Get-Content -LiteralPath $markerPath -Raw | ConvertFrom-Json
      if (-not $marker.workspaceId -or $pointer.restoredId -cne $marker.workspaceId) { throw 'Pointer does not match the restored workspace identity' }
      $selectedDb = Resolve-InstallerRegularPath (Join-Path $restoredDirectory 'xl-billing-test-profile.sqlite3') $false
      $pointerHash = (Get-FileHash -LiteralPath $pointerPath -Algorithm SHA256).Hash
      if ($attempt -eq 1) {
        $expectedDatabase = $selectedDb
        $expectedPointerHash = $pointerHash
        $originalHash = (Get-FileHash -LiteralPath $defaultDb -Algorithm SHA256).Hash
        $result.restoredProfileDirectory = $restoredDirectory
        $result.checks += 'PASS: clean shortcut created the original workspace, then the production GUI verified, restored and selected the backup copy'
      } elseif ($selectedDb -ine $expectedDatabase -or $pointerHash -ne $expectedPointerHash) {
        throw 'Normal shortcut did not preserve the same restored workspace selection'
      }
      $root = [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
      $result.checks += "PASS: exact restored business visible on launch $attempt ($businessNavigation)"
      Invoke-InstallerControl $root 'Settings'
      if ($isolation -eq 'EPHEMERAL_HOSTED_RUNNER') {
        $setupButton = Wait-InstallerAutomationName $root 'Set up' -RequireEnabled
        $setupButton.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
        $startButton = Wait-InstallerAutomationName $root 'Start' -RequireEnabled
        $startButton.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
        $null = Wait-InstallerAutomationName $root 'OneDrive is not signed in on this PC'
        $result.checks += "PASS: restored workspace shows the signed-out OneDrive message on launch $attempt"
      }
      # Health is in the current App Checks category, not the default Backup page.
      $diagnosticsCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, 'App Checks')
      $deadline = [DateTime]::UtcNow.AddSeconds(15)
      do {
        $diagnostics = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $diagnosticsCondition)
        if ($null -eq $diagnostics) { Start-Sleep -Milliseconds 200 }
      } while ($null -eq $diagnostics -and [DateTime]::UtcNow -lt $deadline)
      if ($null -eq $diagnostics) { throw 'Installed App Checks category is not accessible' }
      $diagnostics.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      $healthCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, 'Check database health')
      $deadline = [DateTime]::UtcNow.AddSeconds(15)
      do {
        $healthButton = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $healthCondition)
        if ($null -eq $healthButton) { Start-Sleep -Milliseconds 200 }
      } while ($null -eq $healthButton -and [DateTime]::UtcNow -lt $deadline)
      if ($null -eq $healthButton) { throw 'Installed database health control is not accessible' }
      $healthButton.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
      # Startup reads the Rust-canonicalized selection.directory. On Windows
      # its local drive path may carry the verbatim prefix after restarting.
      # Accept exactly the same full local path with or without that prefix.
      if ($expectedDatabase -notmatch '^[A-Za-z]:\\') { throw 'Expected a fully qualified local drive database' }
      $verb = '\\?\' + $expectedDatabase
      $plainCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $expectedDatabase, [System.Windows.Automation.PropertyConditionFlags]::IgnoreCase)
      $verbCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $verb, [System.Windows.Automation.PropertyConditionFlags]::IgnoreCase)
      $pathCondition = [System.Windows.Automation.OrCondition]::new($plainCondition, $verbCondition)
      $deadline = [DateTime]::UtcNow.AddSeconds(15)
      do {
        $pathNode = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $pathCondition)
        if ($null -eq $pathNode) { Start-Sleep -Milliseconds 200 }
      } while ($null -eq $pathNode -and [DateTime]::UtcNow -lt $deadline)
      if ($null -eq $pathNode) {
        $names = @($root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition) | ForEach-Object { $_.Current.Name } | Where-Object { $_ -match 'sqlite3|health check failed|database unavailable' } | Select-Object -Unique -First 8)
        throw "Installed application health did not identify the restored database path. Database labels: $($names -join '; ')"
      }
      $observedHealthPath = [string]$pathNode.Current.Name
      # This invokes the normal native close listener; no forced termination can
      # satisfy the launch/restart acceptance assertion.
      if (-not $app.CloseMainWindow()) { throw 'Installed application refused native close' }
      if (-not $app.WaitForExit(15000)) { throw 'Installed application did not exit cleanly' }
      if ($app.ExitCode -ne 0) { throw "Installed application exited with $($app.ExitCode)" }
      $result.launches += [ordered]@{ attempt = $attempt; processId = $app.Id; startedAt = $startedAt; exitedAt = [DateTime]::UtcNow.ToString('o'); title = $title; restoredBusinessVisible = $restoredBusinessVisible; healthDatabasePath = $observedHealthPath; exitCode = $app.ExitCode; executable = $exe }
    } finally {
      # Cleanup only after the assertion; forced cleanup never yields a PASS.
      if (-not $app.HasExited) { Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue }
    }
  }
  $result.checks += 'PASS: ordinary installed shortcut reopens the selected restored copy and closes normally'
  $restoredDatabase = $expectedDatabase
  $result.databaseSha256BeforeUninstall = (Get-FileHash $restoredDatabase -Algorithm SHA256).Hash.ToLowerInvariant()
  $uninstaller = Join-Path $installDirectory 'uninstall.exe'
  if (-not (Test-Path $uninstaller)) { throw 'Uninstaller is missing' }
  $uninstall = Start-Process -FilePath $uninstaller -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
  if ($uninstall.ExitCode -ne 0) { throw "Uninstaller failed with $($uninstall.ExitCode)" }
  $deadline = [DateTime]::UtcNow.AddSeconds(15)
  while ((Test-Path $exe) -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 200 }
  if (Test-Path $exe) { throw 'Uninstaller left the installed executable' }
  if (-not (Test-Path $restoredDatabase)) { throw 'Uninstall removed the disposable restored database' }
  $result.databaseSha256AfterUninstall = (Get-FileHash $restoredDatabase -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($result.databaseSha256BeforeUninstall -ne $result.databaseSha256AfterUninstall) { throw 'Uninstall changed the restored synthetic database contents' }
  if ((Get-FileHash -LiteralPath $defaultDb -Algorithm SHA256).Hash -ne $originalHash -or
      (Get-FileHash -LiteralPath $pointerPath -Algorithm SHA256).Hash -ne $expectedPointerHash -or
      (Get-FileHash -LiteralPath $backupDb -Algorithm SHA256).Hash -ine $nativeResults.restoreBackupSha256 -or
      (Get-FileHash -LiteralPath $backupManifest -Algorithm SHA256).Hash -ne $backupManifestHash) {
    throw 'Original workspace, selection pointer or supplied backup changed after restored startup and uninstall'
  }
  $result.checks += 'PASS: uninstall removes installed executable and preserves the original workspace, backup, selected database and pointer bytes'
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
