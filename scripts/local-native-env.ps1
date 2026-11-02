# Source from the repository root for the approved local Windows toolchain.
$xlRoot = Split-Path -Parent $PSScriptRoot
$env:CARGO_HOME = Join-Path $xlRoot '.cache\cargo'
$env:RUSTUP_HOME = Join-Path $xlRoot '.cache\rustup'
$xlNode = 'C:\dev\tools\node-v24.22.0-win-x64'
$env:PATH = "$xlNode;$env:CARGO_HOME\bin;$env:PATH"
$env:CARGO_BUILD_JOBS = '2'
$env:CARGO_INCREMENTAL = '0'
$env:CARGO_PROFILE_DEV_DEBUG = '0'
$xlVswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
if (Test-Path -LiteralPath $xlVswhere) {
    $xlVsPath = & $xlVswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if ($xlVsPath) {
        $xlDevCmd = Join-Path $xlVsPath 'Common7\Tools\VsDevCmd.bat'
        $xlEnvironment = & $env:ComSpec /d /s /c "`"$xlDevCmd`" -host_arch=x64 -arch=x64 >nul && set"
        foreach ($xlEntry in $xlEnvironment) {
            if ($xlEntry -match '^([^=]+)=(.*)$') {
                [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process')
            }
        }
    }
}
