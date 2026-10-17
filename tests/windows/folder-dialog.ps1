# Test-only UI Automation for an actual OS folder picker owned by the acceptance app.
param(
  [Parameter(Mandatory=$true)][int]$OwnedProcessId,
  [Parameter(Mandatory=$true)][string]$DialogTitle,
  [string]$FolderPath,
  [switch]$Cancel,
  [Parameter(Mandatory=$true)][string]$ScreenshotPath
)
$ErrorActionPreference = 'Stop'
if ($env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC -ne '1') { throw 'Synthetic acceptance opt-in required' }
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Drawing
$condition = [System.Windows.Automation.AndCondition]::new(
  [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $OwnedProcessId),
  [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $DialogTitle)
)
$deadline = [DateTime]::UtcNow.AddSeconds(25)
# Owned modal windows can be nested beneath the application in the UIA tree.
# Match both exact title and process; do not accept an unrelated system dialog.
$dialog = $null
while ($null -eq $dialog -and [DateTime]::UtcNow -lt $deadline) {
  $dialog = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
  if ($null -eq $dialog) { Start-Sleep -Milliseconds 150 }
}
if ($null -eq $dialog) {
  $windows = [System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
  $windows | ForEach-Object { @{ name=$_.Current.Name; processId=$_.Current.ProcessId; id=$_.Current.AutomationId } } | ConvertTo-Json -Depth 3 | Write-Output
  throw "Owned native folder dialog not found: $DialogTitle (PID $OwnedProcessId)"
}
$bounds = $dialog.Current.BoundingRectangle
$bitmap = [System.Drawing.Bitmap]::new([int]$bounds.Width, [int]$bounds.Height)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
try {
  $graphics.CopyFromScreen([int]$bounds.Left, [int]$bounds.Top, 0, 0, $bitmap.Size)
  $bitmap.Save($ScreenshotPath)
} finally { $graphics.Dispose(); $bitmap.Dispose() }
function Find-Control([string]$Id) {
  $idCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::AutomationIdProperty, $Id)
  return $dialog.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $idCondition)
}
if ($Cancel) {
  $button = Find-Control '2'
} else {
  if (-not (Test-Path -LiteralPath $FolderPath -PathType Container)) { throw 'Select only an existing synthetic test folder' }
  $edit = Find-Control '1148'
  if ($null -eq $edit) {
    $nodes = $dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    $nodes | ForEach-Object { @{ name=$_.Current.Name; id=$_.Current.AutomationId; type=$_.Current.ControlType.ProgrammaticName } } | ConvertTo-Json -Depth 3 | Write-Output
    throw 'Native folder-name control is unavailable'
  }
  $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($FolderPath)
  $button = Find-Control '1'
}
if ($null -eq $button) { throw 'Native folder selection/cancel button is unavailable' }
$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
@{ dialogTitle=$DialogTitle; processId=$OwnedProcessId; cancelled=[bool]$Cancel; selectedFolder=$(if ($Cancel) { $null } else { $FolderPath }); screenshot=$ScreenshotPath } | ConvertTo-Json -Compress
