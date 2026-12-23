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

# UIA may wrap the label or place the checkbox below the viewport.
function Select-InstallerRestoreConsent {
  param($Candidates, $VerifiedGroupCandidates, [string]$Name)
  $normalizedName = ($Name -replace '\s+', ' ').Trim()
  $matches = @($Candidates | Where-Object {
    $_.Current.IsEnabled -and (($_.Current.Name -replace '\s+', ' ').Trim() -ceq $normalizedName)
  })
  if ($matches.Count -gt 1) { throw 'Ambiguous restore consent checkbox' }
  if ($matches.Count -eq 1) { return $matches[0] }
  # Only the verified preview may supply a differently named checkbox.
  $matches = @($VerifiedGroupCandidates | Where-Object { $_.Current.IsEnabled })
  if ($matches.Count -gt 1) { throw 'Ambiguous checkbox in verified backup details' }
  if ($matches.Count -eq 1) { return $matches[0] }
}

function Wait-InstallerRestoreConsent {
  param($App, [int]$TimeoutSeconds = 15)
  $name = 'I understand this opens a separate saved copy. Keep my current data safe and unchanged.'
  $type = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::CheckBox
  )
  $groupCondition = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::NameProperty, 'Verified backup details'
  )
  $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
  do {
    $App.Refresh()
    if ($App.HasExited -or $App.MainWindowHandle -eq 0) { throw 'Owned installer window unavailable during restore consent' }
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($App.MainWindowHandle)
    $candidates = @($root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $type))
    $groups = @($root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $groupCondition))
    $scoped = @()
    foreach ($group in $groups) {
      foreach ($node in $group.FindAll([System.Windows.Automation.TreeScope]::Descendants, $type)) {
        $scoped += $node
      }
    }
    $box = Select-InstallerRestoreConsent $candidates $scoped $name
    if ($null -ne $box) {
      $toggle = $null
      if ($box.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$toggle)) {
        return [pscustomobject]@{ Control = $box; Pattern = $toggle }
      }
    }
    if ([DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 200 }
  } while ([DateTime]::UtcNow -lt $deadline)
  throw "Installed application did not expose a unique enabled restore consent checkbox with TogglePattern (checkboxes: $($candidates.Count); verified preview checkboxes: $($scoped.Count))"
}

# UIA Toggle alone previously failed to update the React consent state.
# Send an ordinary key only when the exact owned control has keyboard focus.
function Invoke-InstallerOwnedKey {
  param($App, $Control, [ValidateSet(' ', '{ENTER}')][string]$Key)
  $App.Refresh()
  if ($App.HasExited -or $App.MainWindowHandle -eq 0) { throw 'Owned installer window is unavailable' }
  $handle = $App.MainWindowHandle
  if (-not ('InstallerOwnedForeground' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class InstallerOwnedForeground {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
  }
  $shell = New-Object -ComObject WScript.Shell
  if ([InstallerOwnedForeground]::GetForegroundWindow() -ne $handle) {
    if (-not $shell.AppActivate($App.Id)) { throw 'Cannot activate the owned installer window' }
  }
  $scroll = $null
  if ($Control.Current.IsOffscreen -and $Control.TryGetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern, [ref]$scroll)) {
    $scroll.ScrollIntoView()
  }
  $Control.SetFocus()
  $deadline = [DateTime]::UtcNow.AddSeconds(5)
  do {
    $focused = [System.Windows.Automation.AutomationElement]::FocusedElement
    if ([InstallerOwnedForeground]::GetForegroundWindow() -eq $handle -and
        $null -ne $focused -and [System.Windows.Automation.Automation]::Compare($Control, $focused) -and
        $Control.Current.IsEnabled -and -not $Control.Current.IsOffscreen) {
      $shell.SendKeys($Key)
      return
    }
    if ([DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 100 }
  } while ([DateTime]::UtcNow -lt $deadline)
  throw 'Owned visible installer control did not receive keyboard focus; no key was sent'
}

# Windows can lose one key press while it gives the focus back after a native
# dialog closes. Check the result of the key, and send it again only while the
# result is still missing. A control that never reacts fails the run.
# SendKey gets the try number, so it can refuse a second press.
function Invoke-InstallerConfirmedKey {
  param(
    [Parameter(Mandatory = $true)][string]$Name,
    [Parameter(Mandatory = $true)][scriptblock]$SendKey,
    [Parameter(Mandatory = $true)][scriptblock]$TestResult,
    [Parameter(Mandatory = $true)][string]$FailureMessage,
    [int]$MaxTries = 3,
    [int]$SecondsPerTry = 5
  )
  for ($try = 1; $try -le $MaxTries; $try++) {
    $null = & $SendKey $try
    $deadline = [DateTime]::UtcNow.AddSeconds($SecondsPerTry)
    while ($true) {
      if (& $TestResult) {
        if ($try -gt 1) { Write-Host "::warning::Installer check: '$Name' needed $try key presses" }
        return $try
      }
      if ([DateTime]::UtcNow -ge $deadline) { break }
      Start-Sleep -Milliseconds 200
    }
  }
  throw "$FailureMessage (key presses sent: $MaxTries)"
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
