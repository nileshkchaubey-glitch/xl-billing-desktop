$ErrorActionPreference = 'Stop'
if ($env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC -ne '1') { throw 'Disposable synthetic profile opt-in is required' }
$evidence = $env:XL_WINDOWS_EVIDENCE
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Use the isolated local acceptance wrapper outside disposable GitHub runners' }
$evidence = [IO.Path]::GetFullPath($evidence)
New-Item -ItemType Directory -Force $evidence | Out-Null
$profile = Join-Path $evidence 'synthetic-profile'
if (Test-Path -LiteralPath $profile) { throw 'Synthetic profile already exists; never reset an existing profile' }
New-Item -ItemType Directory -Path $profile | Out-Null
# Keep the browser runtime separate from any other WebView2 application.
# This folder is new for the run, like the synthetic SQLite profile.
# Browser caches are not test evidence; keep them out of artifact uploads.
if (-not $env:RUNNER_TEMP -or -not (Test-Path -LiteralPath $env:RUNNER_TEMP -PathType Container)) { throw 'GitHub runner temp folder is unavailable' }
$webview = Join-Path $env:RUNNER_TEMP ('xl-webview-' + [guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $webview) { throw 'WebView2 test folder already exists; never reuse an existing folder' }
New-Item -ItemType Directory -Path $webview | Out-Null
$env:WEBVIEW2_USER_DATA_FOLDER = $webview
Write-Host 'Native acceptance: using a dedicated WebView2 user-data folder.'
$database = Join-Path $profile 'xl-billing-test-profile.sqlite3'
$env:XL_WINDOWS_ACCEPTANCE_BRIDGE = (Resolve-Path 'apps/desktop/src-tauri/target/debug/billing-bridge.exe').Path
$commands = @('{"id":1,"command":"bootstrap","args":{}}', '{"id":2,"command":"health","args":{}}')
$initialized = @($commands | & $env:XL_WINDOWS_ACCEPTANCE_BRIDGE $database)
if ($LASTEXITCODE -ne 0 -or $initialized.Count -ne 2) { throw 'Synthetic profile initialization failed' }
$initial = $initialized[0] | ConvertFrom-Json
$health = $initialized[1] | ConvertFrom-Json
if ($initial.error -or $health.error -or $null -eq $initial.result -or $null -eq $health.result) { throw 'Initializer returned an invalid response' }
$state = $initial.result
if ($null -ne $state.business -or $null -ne $state.draft -or $state.parties.Count -ne 0 -or $state.items.Count -ne 0 -or $state.invoices.Count -ne 0) { throw 'Synthetic profile must start empty' }
if ($health.result.schemaVersion -ne 11 -or [IO.Path]::GetFullPath($health.result.databasePath) -ine $database -or $health.result.integrity -ne 'ok' -or $health.result.foreignKeyViolations -ne 0) { throw 'Initializer opened an unexpected or invalid database' }
[IO.File]::WriteAllText((Join-Path $profile 'xl-synthetic-profile.json'), '{"formatVersion":1,"syntheticOnly":true}', [Text.UTF8Encoding]::new($false))
$env:XL_WINDOWS_PROFILE_DIR = $profile
$env:XL_WINDOWS_EVIDENCE = $evidence
$env:TAURI_APPLICATION = (Resolve-Path 'apps/desktop/src-tauri/target/debug/xl-billing-desktop.exe').Path
$env:TAURI_WEBVIEW_AUTOMATION = 'true'
$env:XL_EDGE_DRIVER_DIRECT = '1'
$driverLog = Join-Path (Resolve-Path $evidence) 'msedgedriver.log'
$driver = Start-Process $env:XL_EDGE_DRIVER -ArgumentList @('--port=4444', '--verbose', "--log-path=$driverLog") -PassThru -NoNewWindow `
  -RedirectStandardOutput "$evidence/msedgedriver.stdout.log" -RedirectStandardError "$evidence/msedgedriver.stderr.log"
try {
  $ready = $false
  for ($attempt = 0; $attempt -lt 60; $attempt++) {
    if ($driver.HasExited) { throw "Tauri WebDriver exited with $($driver.ExitCode)" }
    try {
      Invoke-RestMethod 'http://127.0.0.1:4444/status' -TimeoutSec 2 | Out-Null
      $ready = $true
      break
    } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $ready) { throw 'Tauri WebDriver did not become ready' }
  node tests/windows/native-acceptance.mjs 2>&1 | Tee-Object "$evidence/acceptance.log"
  $result = $LASTEXITCODE
} finally {
  Get-CimInstance Win32_Process | Where-Object { $_.Name -in @('msedgedriver.exe','xl-billing-desktop.exe','msedgewebview2.exe') } |
    Select-Object Name,ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Depth 4 | Set-Content "$evidence/native-processes.json"
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $screen = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $bitmap = [System.Drawing.Bitmap]::new($screen.Width, $screen.Height)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  try {
    $graphics.CopyFromScreen($screen.Left, $screen.Top, 0, 0, $bitmap.Size)
    $bitmap.Save((Join-Path (Resolve-Path $evidence) 'windows-desktop.png'))
  } finally { $graphics.Dispose(); $bitmap.Dispose() }
  Stop-Process -Id $driver.Id -Force -ErrorAction SilentlyContinue
  Get-Process msedgedriver,xl-billing-desktop -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
exit $result
