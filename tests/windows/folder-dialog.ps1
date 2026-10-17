# Test-only operation of actual native controls in the owned OS folder picker.
param(
  [Parameter(Mandatory=$true)][int]$OwnedProcessId,
  [Parameter(Mandatory=$true)][string]$DialogTitle,
  [string]$FolderPath,
  [switch]$Cancel,
  [Parameter(Mandatory=$true)][string]$ScreenshotPath
)
$ErrorActionPreference = 'Stop'
if ($env:XL_WINDOWS_ACCEPTANCE_SYNTHETIC -ne '1') { throw 'Synthetic acceptance opt-in required' }
Add-Type -AssemblyName System.Drawing
# Common dialogs can expose virtual UIA controls with no HWND. Resolve native
# windows/controls by exact process, title, class and ID, retaining containment
# checks. This operates the real picker; no selected path is injected into IPC.
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class OwnedFolderControls {
  public delegate bool EnumWindowProc(IntPtr window, IntPtr data);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowProc callback, IntPtr data);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumWindowProc callback, IntPtr data);
  [DllImport("user32.dll")] public static extern bool IsChild(IntPtr parent, IntPtr child);
  [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr window);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect bounds);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
  [DllImport("user32.dll", EntryPoint="SendMessageTimeoutW", ExactSpelling=true, CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr SetTextMessage(IntPtr window, uint message, UIntPtr wParam, string text, uint flags, uint timeout, out UIntPtr result);
  [DllImport("user32.dll", EntryPoint="SendMessageTimeoutW", ExactSpelling=true, CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr GetTextMessage(IntPtr window, uint message, UIntPtr wParam, StringBuilder text, uint flags, uint timeout, out UIntPtr result);
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)] public static extern IntPtr SendMessageTimeout(IntPtr window, uint message, UIntPtr wParam, IntPtr lParam, uint flags, uint timeout, out UIntPtr result);
  public static string ClassName(IntPtr window) {
    var name = new StringBuilder(256); GetClassName(window, name, name.Capacity); return name.ToString();
  }
  public static IntPtr Dialog(uint process, string title) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((window, data) => {
      GetWindowThreadProcessId(window, out uint owner);
      if (owner != process || ClassName(window) != "#32770") return true;
      var caption = new StringBuilder(1024); GetWindowText(window, caption, caption.Capacity);
      if (caption.ToString() != title) return true;
      found = window; return false;
    }, IntPtr.Zero);
    return found;
  }
  public static IntPtr Control(IntPtr parent, int id, string className) {
    var matches = new List<IntPtr>();
    EnumChildWindows(parent, (window, data) => {
      if (GetDlgCtrlID(window) == id && (className == null || ClassName(window) == className)) matches.Add(window);
      return true;
    }, IntPtr.Zero);
    if (matches.Count != 1) throw new Exception("Expected exactly one owned native control: " + id + "; found " + matches.Count);
    return matches[0];
  }
  public static IntPtr FolderEdit(IntPtr dialog) {
    IntPtr parent;
    try { parent = Control(dialog, 1152, null); }
    catch { parent = Control(dialog, 1148, null); }
    if (ClassName(parent) == "Edit") return parent;
    var edits = new List<IntPtr>();
    EnumChildWindows(parent, (window, data) => { if (ClassName(window) == "Edit") edits.Add(window); return true; }, IntPtr.Zero);
    if (edits.Count != 1) throw new Exception("Expected exactly one native folder-name edit control");
    return edits[0];
  }
}
'@
$deadline = [DateTime]::UtcNow.AddSeconds(25)
$dialogHandle = [IntPtr]::Zero
while ($dialogHandle -eq [IntPtr]::Zero -and [DateTime]::UtcNow -lt $deadline) {
  $dialogHandle = [OwnedFolderControls]::Dialog([uint32]$OwnedProcessId, $DialogTitle)
  if ($dialogHandle -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 150 }
}
if ($dialogHandle -eq [IntPtr]::Zero) { throw "Owned native folder dialog not found: $DialogTitle (PID $OwnedProcessId)" }
function Assert-OwnedControl([IntPtr]$Handle) {
  [uint32]$owner = 0
  [OwnedFolderControls]::GetWindowThreadProcessId($Handle, [ref]$owner) | Out-Null
  if ($owner -ne $OwnedProcessId -or -not [OwnedFolderControls]::IsChild($dialogHandle, $Handle)) {
    throw "Refusing unowned native control: handle=$Handle owner=$owner expected=$OwnedProcessId dialog=$dialogHandle"
  }
}
$bounds = [OwnedFolderControls+Rect]::new()
if (-not [OwnedFolderControls]::GetWindowRect($dialogHandle, [ref]$bounds)) { throw 'Cannot capture the owned folder dialog' }
$bitmap = [System.Drawing.Bitmap]::new($bounds.Right - $bounds.Left, $bounds.Bottom - $bounds.Top)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
try {
  $graphics.CopyFromScreen($bounds.Left, $bounds.Top, 0, 0, $bitmap.Size)
  $bitmap.Save($ScreenshotPath)
} finally { $graphics.Dispose(); $bitmap.Dispose() }
if (-not $Cancel) {
  if (-not (Test-Path -LiteralPath $FolderPath -PathType Container)) { throw 'Select only an existing synthetic test folder' }
  $editHandle = [OwnedFolderControls]::FolderEdit($dialogHandle)
  Assert-OwnedControl $editHandle
  [UIntPtr]$textResult = [UIntPtr]::Zero
  if ([OwnedFolderControls]::SetTextMessage($editHandle, 0x000C, [UIntPtr]::Zero, $FolderPath, 2, 5000, [ref]$textResult) -eq [IntPtr]::Zero) { throw 'Cannot enter the native folder path' }
  $entered = [System.Text.StringBuilder]::new(32768)
  if ([OwnedFolderControls]::GetTextMessage($editHandle, 0x000D, [UIntPtr]::new([uint64]$entered.Capacity), $entered, 2, 5000, [ref]$textResult) -eq [IntPtr]::Zero) { throw 'Cannot read the native folder control' }
  if ($entered.ToString() -ne $FolderPath) { throw 'Native folder control did not retain the requested path' }
}
$buttonId = if ($Cancel) { 2 } else { 1 }
$buttonHandle = [OwnedFolderControls]::Control($dialogHandle, $buttonId, 'Button')
Assert-OwnedControl $buttonHandle
[UIntPtr]$clicked = [UIntPtr]::Zero
if ([OwnedFolderControls]::SendMessageTimeout($buttonHandle, 0x00F5, [UIntPtr]::Zero, [IntPtr]::Zero, 2, 5000, [ref]$clicked) -eq [IntPtr]::Zero) {
  throw 'Native folder selection/cancellation button timed out'
}
@{ dialogTitle=$DialogTitle; processId=$OwnedProcessId; cancelled=[bool]$Cancel; selectedFolder=$(if ($Cancel) { $null } else { $FolderPath }); screenshot=$ScreenshotPath; route='owned native Win32 controls' } | ConvertTo-Json -Compress
