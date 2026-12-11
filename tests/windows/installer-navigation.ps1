# Installer UI navigation only. Dot-sourcing does not launch or install anything.
# Select the actual accessible control, not a same-named HTML label.
function Wait-InstallerControlPattern {
  param(
    $Root,
    [Parameter(Mandatory = $true)][string]$Name,
    [Parameter(Mandatory = $true)]$ControlType,
    [Parameter(Mandatory = $true)]$PatternId,
    [scriptblock]$FindByName = {
      param($Window, $Label)
      $condition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::NameProperty, $Label
      )
      foreach ($node in $Window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)) { $node }
    },
    [scriptblock]$GetPattern = {
      param($Node, $Id)
      $pattern = $null
      if ($Node.TryGetCurrentPattern($Id, [ref]$pattern)) { $pattern }
    },
    [scriptblock]$AcceptPattern = { param($Pattern) $true },
    [int]$TimeoutSeconds = 15
  )
  $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
  do {
    $matches = @(
      foreach ($node in (& $FindByName $Root $Name)) {
        if ($node.Current.Name -cne $Name -or $node.Current.ControlType -ne $ControlType -or
            $node.Current.IsOffscreen -or -not $node.Current.IsEnabled) { continue }
        $pattern = & $GetPattern $node $PatternId
        if ($null -ne $pattern -and (& $AcceptPattern $pattern)) { $pattern }
      }
    )
    if ($matches.Count -eq 1) { return $matches[0] }
    if ($matches.Count -gt 1) { throw "Ambiguous installed control: $Name" }
    if ([DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 200 }
  } while ([DateTime]::UtcNow -lt $deadline)
  throw "Installed application did not show the required enabled visible control and pattern: $Name"
}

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
