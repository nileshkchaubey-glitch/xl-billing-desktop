# Installer UI navigation only. Dot-sourcing does not launch or install anything.
function Wait-InstallerRestoredBusiness {
  param(
    [Parameter(Mandatory = $true)][string]$ExpectedBusiness,
    [Parameter(Mandatory = $true)][scriptblock]$FindVisible,
    [Parameter(Mandatory = $true)][scriptblock]$InvokeNavigation,
    [int]$TimeoutSeconds = 30
  )
  $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
  $expanded = $false
  do {
    if ($null -ne (& $FindVisible $ExpectedBusiness $false)) {
      return $(if ($expanded) { 'EXPANDED_NAVIGATION' } else { 'ALREADY_VISIBLE' })
    }
    if (-not $expanded) {
      $show = & $FindVisible 'Show navigation' $true
      if ($null -ne $show) {
        $null = & $InvokeNavigation $show
        $expanded = $true
        # Invoking the control alone never satisfies the identity assertion.
        if ($null -ne (& $FindVisible $ExpectedBusiness $false)) {
          return 'EXPANDED_NAVIGATION'
        }
      }
    }
    if ([DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 200 }
  } while ([DateTime]::UtcNow -lt $deadline)
  throw "Installed owner executable did not render the restored business through Windows accessibility (Show navigation invoked: $expanded)"
}
