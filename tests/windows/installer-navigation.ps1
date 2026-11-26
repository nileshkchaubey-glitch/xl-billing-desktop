# Installer UI navigation only. Dot-sourcing does not launch or install anything.
function Expand-InstallerNavigationControl {
  param(
    [Parameter(Mandatory = $true)]$Control,
    [scriptblock]$GetExpansionPattern = {
      param($Node)
      $pattern = $null
      if (-not $Node.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$pattern)) {
        throw 'Show navigation does not expose ExpandCollapsePattern'
      }
      return $pattern
    }
  )
  # The HTML button has aria-expanded. WebView2 exposes ExpandCollapse, not
  # Invoke, for this control. Require a real collapsed control and expand it.
  $expansion = & $GetExpansionPattern $Control
  if ($null -eq $expansion -or [string]$expansion.Current.ExpandCollapseState -cne 'Collapsed') {
    throw 'Show navigation must be a collapsed ExpandCollapse control'
  }
  $expansion.Expand()
}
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
