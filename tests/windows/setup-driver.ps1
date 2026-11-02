$ErrorActionPreference = 'Stop'
$evidence = 'artifacts/windows-acceptance'
New-Item -ItemType Directory -Force $evidence | Out-Null
$runtime = Get-ChildItem "${env:ProgramFiles(x86)}/Microsoft/EdgeWebView/Application/*/msedgewebview2.exe" |
  Sort-Object { [version]$_.VersionInfo.ProductVersion } -Descending | Select-Object -First 1
if (-not $runtime) { throw 'Installed Microsoft WebView2 runtime was not found' }
$runtimeVersion = $runtime.VersionInfo.ProductVersion
$major = $runtimeVersion.Split('.')[0]
$driverDirectory = Join-Path $env:RUNNER_TEMP 'xl-edge-driver'
New-Item -ItemType Directory -Force $driverDirectory | Out-Null
$zip = Join-Path $driverDirectory 'edgedriver.zip'
$driverVersion = $runtimeVersion
try {
  Invoke-WebRequest "https://msedgedriver.microsoft.com/$driverVersion/edgedriver_win64.zip" -OutFile $zip
} catch {
  $driverVersion = (Invoke-RestMethod "https://msedgedriver.microsoft.com/LATEST_RELEASE_${major}_WINDOWS").Trim()
  if (($driverVersion.Split('.')[0..2] -join '.') -ne ($runtimeVersion.Split('.')[0..2] -join '.')) {
    throw "EdgeDriver $driverVersion does not match WebView2 $runtimeVersion"
  }
  Invoke-WebRequest "https://msedgedriver.microsoft.com/$driverVersion/edgedriver_win64.zip" -OutFile $zip
}
Expand-Archive $zip -DestinationPath $driverDirectory -Force
$driver = Join-Path $driverDirectory 'msedgedriver.exe'
$signature = Get-AuthenticodeSignature $driver
if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Microsoft Corporation') {
  throw "EdgeDriver Microsoft Authenticode validation failed: $($signature.Status)"
}
"XL_EDGE_DRIVER=$driver" | Out-File -FilePath $env:GITHUB_ENV -Append
@{
  webView2Version = $runtimeVersion
  webView2Path = $runtime.FullName
  edgeDriverVersion = $driverVersion
  driverSha256 = (Get-FileHash $driver -Algorithm SHA256).Hash.ToLowerInvariant()
  signature = [string]$signature.Status
  signer = $signature.SignerCertificate.Subject
  windows = [System.Environment]::OSVersion.VersionString
  runnerImage = $env:ImageVersion
} | ConvertTo-Json | Set-Content "$evidence/platform.json"
