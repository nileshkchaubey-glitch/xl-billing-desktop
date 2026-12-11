#Requires -Version 7
<#
.SYNOPSIS
  Publish a tested XL Billing installer as a signed app update on Cloudflare Pages.

.DESCRIPTION
  Run on the Dell from the repository root, only after the owner said "release banao"
  and the installer passed Windows acceptance (see docs/RELEASE_PLAYBOOK.md).
  1. Signs the exact installer with the private updater key (asks for its password).
  2. Writes latest.json for the Tauri updater.
  3. Deploys installer + latest.json to https://xl-billing-updates.pages.dev.
  The private key never leaves the Dell and is never committed.

.EXAMPLE
  ./scripts/publish-update.ps1 -Installer releases\0.1.15\XL-Billing_0.1.15_x64-setup.exe -Version 0.1.15 -Notes "Reports and app updates"
#>
param(
  [Parameter(Mandatory)] [string] $Installer,
  [Parameter(Mandatory)] [string] $Version,
  [string] $Notes = '',
  [string] $KeyPath = (Join-Path $env:USERPROFILE '.tauri\xl-billing-updater.key'),
  [string] $Project = 'xl-billing-updates'
)
$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Installer)) { throw "Installer not found: $Installer" }
if (-not (Test-Path -LiteralPath $KeyPath)) { throw "Updater private key not found: $KeyPath" }
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Version must look like 0.1.15" }
$appVersion = (Get-Content apps/desktop/src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
if ($appVersion -ne $Version) { throw "tauri.conf.json is $appVersion but -Version is $Version. Publish from the release commit." }

$site = Join-Path '.cache' "update-site-$Version"
if (Test-Path $site) { Remove-Item -LiteralPath $site -Recurse -Force }
New-Item -ItemType Directory -Path $site | Out-Null
$fileName = "XL-Billing_${Version}_x64-setup.exe"
$target = Join-Path $site $fileName
Copy-Item -LiteralPath $Installer -Destination $target
$sha = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant()

Write-Host 'Signing the installer. Enter the updater key password when asked.'
npx tauri signer sign --private-key-path $KeyPath --app-version $Version $target
if ($LASTEXITCODE -ne 0) { throw 'Signing failed' }
$signature = (Get-Content -LiteralPath "$target.sig" -Raw).Trim()

$manifest = [ordered]@{
  version   = $Version
  notes     = $Notes
  pub_date  = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')
  platforms = [ordered]@{
    'windows-x86_64' = [ordered]@{
      signature = $signature
      url       = "https://$Project.pages.dev/$fileName"
    }
  }
}
$manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $site 'latest.json') -Encoding utf8NoBOM
Remove-Item -LiteralPath "$target.sig"

npx wrangler pages deploy $site --project-name $Project --branch main --commit-dirty=true
if ($LASTEXITCODE -ne 0) { throw 'Cloudflare deploy failed' }

$live = Invoke-RestMethod "https://$Project.pages.dev/latest.json"
if ($live.version -ne $Version) { throw "Published latest.json shows $($live.version), expected $Version" }
Write-Host "Published $Version. Installer SHA-256: $sha"
