#Requires -Version 7
<#
.SYNOPSIS
  Publish a tested XL Billing installer as a signed app update on Cloudflare.

.DESCRIPTION
  Run on the Dell from a checkout of the release commit, only after the owner said
  "release banao" and the installer passed Windows acceptance (docs/RELEASE_PLAYBOOK.md).
  1. Signs the exact installer with the private updater key (asks for its password),
     bound to the version.
  2. Deploys installer + latest.json to the main address, a Cloudflare Worker on
     workers.dev, and to the backup address on pages.dev. Each latest.json points to
     the installer on its own host, so either host works alone.
  The private key never leaves the Dell and is never committed.

.EXAMPLE
  ./scripts/publish-update.ps1 -Installer ..\..\releases\0.1.16\XL-Billing_0.1.16_x64-setup.exe -Version 0.1.16 -Notes "Reports and app updates"
#>
param(
  [Parameter(Mandatory)] [string] $Installer,
  [Parameter(Mandatory)] [string] $Version,
  [string] $Notes = '',
  [string] $KeyPath = (Join-Path $env:USERPROFILE '.tauri\xl-billing-updater.key'),
  [string] $Name = 'xl-billing-updates',
  [string] $WorkersHost = 'xl-billing-updates.nileshk-chaubey.workers.dev'
)
$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Installer)) { throw "Installer not found: $Installer" }
if (-not (Test-Path -LiteralPath $KeyPath)) { throw "Updater private key not found: $KeyPath" }
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw 'Version must look like 0.1.16' }
$config = Get-Content apps/desktop/src-tauri/tauri.conf.json -Raw | ConvertFrom-Json
if ($config.version -ne $Version) { throw "tauri.conf.json is $($config.version) but -Version is $Version. Publish from the release commit." }
if ($config.plugins.updater.endpoints -notcontains "https://$WorkersHost/latest.json") {
  throw "The app does not check https://$WorkersHost/latest.json; publishing there would not reach it."
}

New-Item -ItemType Directory -Force -Path '.cache' | Out-Null
$work = Join-Path (Resolve-Path '.cache') "update-$Version"
if (Test-Path $work) { Remove-Item -LiteralPath $work -Recurse -Force }
New-Item -ItemType Directory -Path $work | Out-Null
$fileName = "XL-Billing_${Version}_x64-setup.exe"
$signed = Join-Path $work $fileName
Copy-Item -LiteralPath $Installer -Destination $signed
$sha = (Get-FileHash -LiteralPath $signed -Algorithm SHA256).Hash.ToLowerInvariant()

Write-Host 'Signing the installer. Enter the updater key password when asked.'
npx tauri signer sign --private-key-path $KeyPath --app-version $Version $signed
if ($LASTEXITCODE -ne 0) { throw 'Signing failed' }
$signature = (Get-Content -LiteralPath "$signed.sig" -Raw).Trim()
$pubDate = [DateTime]::UtcNow.ToString('yyyy-MM-ddTHH:mm:ssZ')

function New-UpdateSite([string] $hostName) {
  $site = Join-Path $work $hostName
  New-Item -ItemType Directory -Path $site | Out-Null
  Copy-Item -LiteralPath $signed -Destination (Join-Path $site $fileName)
  [ordered]@{
    version   = $Version
    notes     = $Notes
    pub_date  = $pubDate
    platforms = [ordered]@{
      'windows-x86_64' = [ordered]@{ signature = $signature; url = "https://$hostName/$fileName" }
    }
  } | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $site 'latest.json') -Encoding utf8NoBOM
  return $site
}

# Main address: an assets-only Worker on workers.dev.
$null = New-UpdateSite $WorkersHost
@"
{ "name": "$Name", "compatibility_date": "2026-12-01", "assets": { "directory": "./$WorkersHost" } }
"@ | Set-Content -LiteralPath (Join-Path $work 'wrangler.jsonc') -Encoding utf8NoBOM
npx wrangler deploy --config (Join-Path $work 'wrangler.jsonc')
if ($LASTEXITCODE -ne 0) { throw 'Cloudflare Worker deploy failed' }

# Backup address on pages.dev (blocked by some providers; a failure here is only a warning).
$pagesSite = New-UpdateSite "$Name.pages.dev"
npx wrangler pages deploy $pagesSite --project-name $Name --branch main --commit-dirty=true
if ($LASTEXITCODE -ne 0) { Write-Warning 'pages.dev backup deploy failed; the main address is still published.' }

$live = $null
foreach ($try in 1..6) {
  try { $live = Invoke-RestMethod "https://$WorkersHost/latest.json"; break } catch { Start-Sleep -Seconds 5 }
}
if ($null -eq $live) { throw "Could not read https://$WorkersHost/latest.json from this PC" }
if ($live.version -ne $Version) { throw "Published latest.json shows $($live.version), expected $Version" }
Write-Host "Published $Version at https://$WorkersHost/latest.json. Installer SHA-256: $sha"
