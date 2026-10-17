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
# Some hosted Windows images expose classic dialog controls as UIA Panes.
# Use their actual Win32 handles, scoped to this exact owned dialog, rather
# than substituting a selected path or bypassing the native picker.
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class OwnedFolderControls {
  public delegate bool EnumChildProc(IntPtr window, IntPtr data);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumChildProc callback, IntPtr data);
  [DllImport("user32.dll")] public static extern bool IsChild(IntPtr parent, IntPtr child);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll", EntryPoint="SendMessageTimeoutW", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr SetTextMessage(IntPtr window, uint message, UIntPtr wParam, string text, uint flags, uint timeout, out UIntPtr result);
  [DllImport("user32.dll", EntryPoint="SendMessageTimeoutW", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr GetTextMessage(IntPtr window, uint message, UIntPtr wParam, StringBuilder text, uint flags, uint timeout, out UIntPtr result);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr SendMessageTimeout(IntPtr window, uint message, UIntPtr wParam, IntPtr lParam, uint flags, uint timeout, out UIntPtr result);
  public static string ClassName(IntPtr window) {
    var name = new StringBuilder(256); GetClassName(window, name, name.Capacity); return name.ToString();
  }
  public static IntPtr EditWithin(IntPtr parent) {
    if (ClassName(parent) == "Edit") return parent;
    var edits = new List<IntPtr>();
    EnumChildWindows(parent, (window, data) => { if (ClassName(window) == "Edit") edits.Add(window); return true; }, IntPtr.Zero);
    if (edits.Count != 1) throw new Exception("Expected exactly one native folder-name edit control");
    return edits[0];
  }
}
'@
$dialogHandle = [IntPtr]::new($dialog.Current.NativeWindowHandle)
function Assert-OwnedControl([IntPtr]$Handle) {
  [uint32]$owner = 0
  [OwnedFolderControls]::GetWindowThreadProcessId($Handle, [ref]$owner) | Out-Null
  if ($owner -ne $OwnedProcessId -or -not [OwnedFolderControls]::IsChild($dialogHandle, $Handle)) {
    throw 'Refusing to operate a native control outside the owned folder dialog'
  }
}
function Find-Control([string]$Id) {
  $idCondition = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::AutomationIdProperty, $Id)
  return $dialog.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $idCondition)
}
if ($Cancel) {
  $button = Find-Control '2'
} else {
  if (-not (Test-Path -LiteralPath $FolderPath -PathType Container)) { throw 'Select only an existing synthetic test folder' }
  $edit = Find-Control '1152'
  if ($null -eq $edit) { $edit = Find-Control '1148' }
  if ($null -eq $edit) { throw 'Native folder-name control is unavailable' }
  $editHandle = [OwnedFolderControls]::EditWithin([IntPtr]::new($edit.Current.NativeWindowHandle))
  Assert-OwnedControl $editHandle
  # WM_SETTEXT/WM_GETTEXT support cross-process controls; GetWindowText does not.
  [UIntPtr]$textResult = [UIntPtr]::Zero
  if ([OwnedFolderControls]::SetTextMessage($editHandle, 0x000C, [UIntPtr]::Zero, $FolderPath, 2, 5000, [ref]$textResult) -eq [IntPtr]::Zero) { throw 'Cannot enter the native folder path' }
  $entered = [System.Text.StringBuilder]::new(32768)
  if ([OwnedFolderControls]::GetTextMessage($editHandle, 0x000D, [UIntPtr]::new([uint64]$entered.Capacity), $entered, 2, 5000, [ref]$textResult) -eq [IntPtr]::Zero) { throw 'Cannot read the native folder control' }
  if ($entered.ToString() -ne $FolderPath) { throw 'Native folder control did not retain the requested path' }
  $button = Find-Control '1'
}
if ($null -eq $button) { throw 'Native folder selection/cancel button is unavailable' }
$buttonHandle = [IntPtr]::new($button.Current.NativeWindowHandle)
Assert-OwnedControl $buttonHandle
if ([OwnedFolderControls]::ClassName($buttonHandle) -ne 'Button') { throw 'Expected a native folder-dialog button' }
[UIntPtr]$clicked = [UIntPtr]::Zero
if ([OwnedFolderControls]::SendMessageTimeout($buttonHandle, 0x00F5, [UIntPtr]::Zero, [IntPtr]::Zero, 2, 5000, [ref]$clicked) -eq [IntPtr]::Zero) {
  throw 'Native folder selection/cancellation button timed out'
}
@{ dialogTitle=$DialogTitle; processId=$OwnedProcessId; cancelled=[bool]$Cancel; selectedFolder=$(if ($Cancel) { $null } else { $FolderPath }); screenshot=$ScreenshotPath; route='owned native Win32 controls' } | ConvertTo-Json -Compress
