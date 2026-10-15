$ErrorActionPreference = 'Stop'
if ($env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC -ne '1') { throw 'Disposable synthetic profile opt-in is required' }
$evidence = $env:XL_WINDOWS_EVIDENCE
New-Item -ItemType Directory -Force $evidence | Out-Null
$env:TAURI_APPLICATION = (Resolve-Path 'apps/desktop/src-tauri/target/debug/xl-billing-desktop.exe').Path
$driver = Start-Process tauri-driver -ArgumentList @('--native-driver', $env:XL_EDGE_DRIVER) -PassThru -NoNewWindow `
  -RedirectStandardOutput "$evidence/tauri-driver.stdout.log" -RedirectStandardError "$evidence/tauri-driver.stderr.log"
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
  Stop-Process -Id $driver.Id -Force -ErrorAction SilentlyContinue
  Get-Process msedgedriver,xl-billing-desktop -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
}
exit $result
