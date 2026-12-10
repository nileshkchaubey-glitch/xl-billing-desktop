# Signs temporary synthetic bytes with the pinned Tauri CLI. Never installs or launches anything.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$tauri = Join-Path $root 'node_modules/.bin/tauri.cmd'
$manifest = Join-Path $root 'apps/desktop/src-tauri/Cargo.toml'
$dir = Join-Path ([IO.Path]::GetTempPath()) ('xl-billing-pilot-qa-' + [guid]::NewGuid())
$oldFixturePath = $env:XL_UPDATER_PILOT_FIXTURES
$utf8 = [Text.UTF8Encoding]::new($false)
function Invoke-Signer {
    & $tauri signer @args *> $null
    if ($LASTEXITCODE -ne 0) { throw 'Tauri fixture signing failed.' }
}
try {
    New-Item -ItemType Directory -Path $dir | Out-Null
    $releaseKey = Join-Path $dir 'release.key'
    $packageKey = Join-Path $dir 'package.key'
    $descriptor = Join-Path $dir 'release.json'
    $package = Join-Path $dir 'XL-Billing-setup.exe'
    # An inert text payload. The .exe suffix exercises the signed URL contract only.
    [IO.File]::WriteAllText($package, 'XL Billing synthetic package-signing fixture (not an executable).', $utf8)
    $size = (Get-Item -LiteralPath $package).Length
    $hash = (Get-FileHash -LiteralPath $package -Algorithm SHA256).Hash.ToLowerInvariant()
    $record = [ordered]@{
        format = 'xl-billing-update/v2'
        appId = 'in.xlbilling.desktop.preview'
        version = '0.1.15'
        channel = 'tauri-pilot-qa'
        platform = 'windows-x86_64'
        sourceSchema = 11
        targetSchema = 11
        url = 'https://updates.example.test/releases/0.1.15/XL-Billing-setup.exe'
        byteCount = $size
        sha256 = $hash
        pilotIdentity = [ordered]@{
            sourceCommit = '12' * 20
            installedExeSha256 = '34' * 32
            installedUninstallerSha256 = '56' * 32
        }
    }
    [IO.File]::WriteAllText($descriptor, ($record | ConvertTo-Json -Compress -Depth 5), $utf8)

    # Disposable fixture keys, never authorized for any installed app or channel.
    $password = [guid]::NewGuid().ToString()
    Invoke-Signer generate -w $releaseKey -p $password
    Invoke-Signer generate -w $packageKey -p $password
    Invoke-Signer sign -f $packageKey -p $password --app-version '0.1.15' $descriptor
    Move-Item -LiteralPath ($descriptor + '.sig') -Destination (Join-Path $dir 'wrong-release.sig')
    Invoke-Signer sign -f $releaseKey -p $password --app-version '0.1.15' $package
    Move-Item -LiteralPath ($package + '.sig') -Destination (Join-Path $dir 'wrong-package.sig')
    Invoke-Signer sign -f $releaseKey -p $password --app-version '0.1.15' $descriptor
    Invoke-Signer sign -f $packageKey -p $password --app-version '0.1.15' $package
    Remove-Item -LiteralPath $releaseKey, $packageKey
    $env:XL_UPDATER_PILOT_FIXTURES = $dir
    & cargo test --locked --offline --manifest-path $manifest --no-default-features --features update-pilot-qa --test update_pilot_qa
    if ($LASTEXITCODE -ne 0) { throw 'Updater pilot fixture tests failed.' }
} finally {
    $env:XL_UPDATER_PILOT_FIXTURES = $oldFixturePath
    if (Test-Path -LiteralPath $dir) { Remove-Item -LiteralPath $dir -Recurse -Force }
}
