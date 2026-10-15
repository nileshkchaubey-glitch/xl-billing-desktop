$ErrorActionPreference = 'Stop'
if ($env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC -ne '1') { throw 'Disposable synthetic profile opt-in is required' }
$evidence = $env:XL_WINDOWS_EVIDENCE
New-Item -ItemType Directory -Force $evidence | Out-Null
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
