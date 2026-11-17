# QA tools only, never part of the application or customer installer.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or -not $env:RUNNER_TEMP) {
    throw 'This portable PDF-reader setup is restricted to disposable GitHub runners.'
}
$version = '26.09.0-0'
$expected = '7A6F256A0DDF7536182246A5733331BF4677CBCC34F4663774947AD34556C8D0'
# Release checksum independently published in the Chocolatey 26.9.0 verification file:
# https://community.chocolatey.org/packages/poppler/26.9.0
$root = Join-Path $env:RUNNER_TEMP 'xl-independent-poppler'
if (Test-Path $root) { throw 'Refusing to reuse an existing PDF-tool destination.' }
New-Item -ItemType Directory $root | Out-Null
$archive = Join-Path $root 'poppler.zip'
Invoke-WebRequest "https://github.com/oschwartz10612/poppler-windows/releases/download/v$version/Release-$version.zip" -OutFile $archive
if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne $expected) {
    throw 'Independent PDF reader checksum mismatch.'
}
Expand-Archive -LiteralPath $archive -DestinationPath (Join-Path $root 'reader')
$tools = @(Get-ChildItem (Join-Path $root 'reader') -Filter pdfinfo.exe -Recurse -File)
if ($tools.Count -ne 1) { throw 'Expected one verified pdfinfo executable.' }
$bin = $tools[0].Directory.FullName
if (-not (Test-Path (Join-Path $bin 'pdftotext.exe'))) { throw 'pdftotext is missing.' }
$bin | Out-File -FilePath $env:GITHUB_PATH -Encoding utf8 -Append
Write-Output "PASS: portable Poppler $version SHA256 $expected; runner-only reader."
