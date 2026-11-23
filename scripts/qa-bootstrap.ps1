# Reusable Windows QA entrypoint. No customer data or installer operations.
[CmdletBinding()]
param(
    [ValidateSet('doctor', 'deps', 'focused', 'sandbox')]
    [string]$Mode = 'doctor',
    [string]$TestPath
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
if ($Mode -ne 'doctor') {
    $gitPaths = @(& git -C $root rev-parse --path-format=absolute --git-dir --git-common-dir)
    if ($LASTEXITCODE -ne 0 -or $gitPaths.Count -ne 2 -or $gitPaths[0] -ieq $gitPaths[1]) {
        throw 'Run this QA mode in a separate linked Git worktree. Doctor is available in the primary checkout.'
    }
}
$expectedNode = 'C:\dev\tools\node-v24.22.0-win-x64'
$nodeExe = Join-Path $expectedNode 'node.exe'
$npmExe = Join-Path $expectedNode 'npm.cmd'
if (-not (Test-Path -LiteralPath $nodeExe) -or -not (Test-Path -LiteralPath $npmExe)) {
    throw 'Pinned Node 24 is missing. Consult docs/WINDOWS_QA_BOOTSTRAP.md; do not upgrade global Node.'
}
$env:Path = "$expectedNode;$env:Path"
$nodeVersion = (& $nodeExe --version).Trim()
if ($nodeVersion -notmatch '^v24\.') { throw "Expected pinned Node 24, found $nodeVersion" }
$head = (& git -C $root rev-parse HEAD).Trim()
$os = Get-CimInstance Win32_OperatingSystem
$freeRamMB = [math]::Round($os.FreePhysicalMemory / 1024)
$drive = [IO.Path]::GetPathRoot($root).Substring(0, 1)
$freeDiskGB = [math]::Round((Get-PSDrive -Name $drive).Free / 1GB, 1)
$rust = (& rustc --version).Trim()
$vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
$msvc = if (Test-Path -LiteralPath $vswhere) {
    & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
} else { $null }
$hasSdk = Test-Path 'C:\Program Files (x86)\Windows Kits\10\Lib'
$hasWebView2 = Test-Path 'C:\Program Files (x86)\Microsoft\EdgeWebView\Application'
$hasBrowser = Test-Path (Join-Path $env:LOCALAPPDATA 'ms-playwright\chromium-1248')
$hasModules = Test-Path (Join-Path $root 'node_modules\.bin\vitest.cmd')
$lockSha = (Get-FileHash -LiteralPath (Join-Path $root 'package-lock.json') -Algorithm SHA256).Hash
$stampFile = Join-Path $root 'node_modules\.xl-qa-lock-sha256'
$depsReady = $hasModules -and (Test-Path -LiteralPath $stampFile) -and
    ((Get-Content -LiteralPath $stampFile -Raw).Trim() -eq $lockSha)
Write-Host "QA source SHA: $head"
Write-Host "Pinned Node: $nodeVersion; Rust: $rust"
Write-Host "Free RAM: $($freeRamMB)MB; free disk: $($freeDiskGB)GB; locked npm dependencies ready: $depsReady"
Write-Host "Windows prerequisites: MSVC=$([bool]$msvc); WindowsSDK=$hasSdk; WebView2=$hasWebView2; cached Chromium=$hasBrowser"
if ($Mode -eq 'doctor') {
    Write-Host 'Mode: read-only doctor. No tests, installs, upgrades, or profile changes.'
    if (-not $depsReady) { Write-Host 'Dependencies not verified against this lockfile: use -Mode deps in this disposable QA worktree.' }
    if (-not (Test-Path "$env:WINDIR\System32\WindowsSandbox.exe")) {
        Write-Host 'Windows Sandbox is not enabled. Do not enable it or reboot automatically.'
    }
    exit 0
}
if ($Mode -eq 'deps') {
    if ($depsReady) { Write-Host 'Locked dependencies already installed. Skipping npm ci.'; exit 0 }
    if ($freeDiskGB -lt 4) { throw 'Under 4 GB free: dependency install blocked to protect system disk.' }
    if ($freeRamMB -lt 1024) { throw 'Under 1 GB available RAM: dependency install blocked.' }
    Write-Host 'Installing only package-lock.json dependencies here. No global upgrades.'
    Push-Location $root
    try {
        & $npmExe ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw "npm ci failed: exit $LASTEXITCODE" }
        Set-Content -LiteralPath $stampFile -Value $lockSha -Encoding ascii
    } finally { Pop-Location }
    exit 0
}
if ($Mode -eq 'focused') {
    if (-not $depsReady) { throw 'Locked npm dependencies not ready. Run -Mode deps first.' }
    if (-not $TestPath -or $TestPath -notmatch '^(apps/desktop/src/.+|packages/.+)\.test\.tsx?$') {
        throw 'Specify one repo-relative React/TS .test.ts or .test.tsx path.'
    }
    $test = Join-Path $root ($TestPath.Replace('/', '\'))
    if (-not (Test-Path -LiteralPath $test -PathType Leaf)) { throw "Test does not exist: $TestPath" }
    Write-Host "Running only: $TestPath. Full CI is unchanged."
    Push-Location $root
    try {
        & $npmExe exec -- vitest run $TestPath --maxWorkers=1 --no-file-parallelism
        if ($LASTEXITCODE -ne 0) { throw "Focused test failed: exit $LASTEXITCODE" }
    } finally { Pop-Location }
    exit 0
}
if ($Mode -eq 'sandbox') {
    $qa = Join-Path $root 'artifacts\qa-sandbox'
    $inputFolder = Join-Path $qa 'synthetic-input'
    New-Item -ItemType Directory -Path $inputFolder -Force | Out-Null
    $safePath = [Security.SecurityElement]::Escape($inputFolder)
    $xml = @"
<Configuration>
  <VGpu>Disable</VGpu>
  <Networking>Disable</Networking>
  <MappedFolders>
    <MappedFolder>
      <HostFolder>$safePath</HostFolder>
      <SandboxFolder>C:\QA-INPUT</SandboxFolder>
      <ReadOnly>true</ReadOnly>
    </MappedFolder>
  </MappedFolders>
  <ClipboardRedirection>Disable</ClipboardRedirection>
  <PrinterRedirection>Disable</PrinterRedirection>
  <MemoryInMB>2048</MemoryInMB>
</Configuration>
"@
    $config = Join-Path $qa 'xl-billing-offline-qa.wsb'
    Set-Content -LiteralPath $config -Value $xml -Encoding utf8
    [xml]$verify = Get-Content -LiteralPath $config -Raw
    $settings = $verify.Configuration
    if ($settings.MappedFolders.MappedFolder.ReadOnly -ne 'true' -or
        $settings.Networking -ne 'Disable' -or $settings.ClipboardRedirection -ne 'Disable' -or
        $settings.PrinterRedirection -ne 'Disable' -or $settings.VGpu -ne 'Disable') {
        throw 'Unsafe Windows Sandbox configuration generated.'
    }
    Write-Host "Prepared offline, read-only Windows Sandbox config: $config"
    Write-Host "Only synthetic, separately approved test files belong in: $inputFolder"
    Write-Host 'This command does NOT enable Windows Sandbox, launch a VM, install an app or copy business data.'
    exit 0
}