# Read-only Windows display evidence. This helper changes only its own process DPI
# awareness, never Windows display resolution, scaling, registry values or app zoom.
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$OutputPath,
    [int]$OwnedApplicationPid = 0,
    [int]$ClientWidth = 0,
    [int]$ClientHeight = 0
)
$ErrorActionPreference = 'Stop'
if (-not $IsWindows) { throw 'Actual Windows is required' }
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class XLDisplayEvidence {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct MonitorInfo { public int Size; public Rect Monitor, Work; public uint Flags; }
  public delegate bool MonitorCallback(IntPtr monitor, IntPtr dc, IntPtr rect, IntPtr data);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonitorCallback callback, IntPtr data);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
  [DllImport("shcore.dll")] static extern int GetScaleFactorForMonitor(IntPtr monitor, out int percent);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor, int type, out uint x, out uint y);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr window);
  [DllImport("user32.dll")] public static extern IntPtr GetWindowDpiAwarenessContext(IntPtr window);
  [DllImport("user32.dll")] public static extern int GetAwarenessFromDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
  public static object[] Monitors() {
    var result = new List<object>();
    MonitorCallback callback = (monitor, dc, rect, data) => {
      var info = new MonitorInfo(); info.Size = Marshal.SizeOf<MonitorInfo>();
      if (!GetMonitorInfo(monitor, ref info)) throw new Exception("GetMonitorInfo failed");
      int scale; uint x, y;
      int scaleResult = GetScaleFactorForMonitor(monitor, out scale);
      int dpiResult = GetDpiForMonitor(monitor, 0, out x, out y);
      result.Add(new { handle = monitor.ToInt64(), primary = (info.Flags & 1) != 0,
        physicalBounds = info.Monitor, physicalWorkArea = info.Work,
        scalePercent = scaleResult == 0 ? (int?)scale : null,
        effectiveDpiX = dpiResult == 0 ? (uint?)x : null,
        effectiveDpiY = dpiResult == 0 ? (uint?)y : null,
        scaleResult, dpiResult });
      return true;
    };
    if (!EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, callback, IntPtr.Zero)) throw new Exception("EnumDisplayMonitors failed");
    GC.KeepAlive(callback);
    return result.ToArray();
  }
}
'@
$helperAwarenessSet = [XLDisplayEvidence]::SetProcessDpiAwarenessContext([IntPtr]::new(-4))
$application = $null
if ($OwnedApplicationPid -gt 0) {
    $ownedProcess = Get-Process -Id $OwnedApplicationPid
    $window = $ownedProcess.MainWindowHandle
    if ($window -eq [IntPtr]::Zero) { throw 'Owned application has no visible main window' }
    if ($ClientWidth -gt 0 -or $ClientHeight -gt 0) {
        if ($ClientWidth -lt 960 -or $ClientHeight -lt 640) { throw 'Requested client size is below the application minimum' }
        $client = [XLDisplayEvidence+Rect]::new()
        $outer = [XLDisplayEvidence+Rect]::new()
        if (-not [XLDisplayEvidence]::GetClientRect($window, [ref]$client) -or -not [XLDisplayEvidence]::GetWindowRect($window, [ref]$outer)) { throw 'Cannot measure owned window' }
        $width = $ClientWidth + ($outer.Right - $outer.Left) - ($client.Right - $client.Left)
        $height = $ClientHeight + ($outer.Bottom - $outer.Top) - ($client.Bottom - $client.Top)
        $primary = @([XLDisplayEvidence]::Monitors() | Where-Object primary)[0].physicalWorkArea
        if ($width -gt ($primary.Right - $primary.Left) -or $height -gt ($primary.Bottom - $primary.Top)) { throw 'Requested native window cannot fit the current monitor work area' }
        if (-not [XLDisplayEvidence]::SetWindowPos($window, [IntPtr]::Zero, $primary.Left, $primary.Top, $width, $height, 0x0004)) { throw 'Cannot resize the owned test window' }
    }
    $client = [XLDisplayEvidence+Rect]::new()
    if (-not [XLDisplayEvidence]::GetClientRect($window, [ref]$client)) { throw 'Cannot measure owned window client area' }
    $application = @{
        pid = $OwnedApplicationPid
        windowHandle = $window.ToInt64()
        windowDpi = [XLDisplayEvidence]::GetDpiForWindow($window)
        awareness = [XLDisplayEvidence]::GetAwarenessFromDpiAwarenessContext([XLDisplayEvidence]::GetWindowDpiAwarenessContext($window))
        clientPixels = @{ width = $client.Right - $client.Left; height = $client.Bottom - $client.Top }
    }
}
$result = @{
    capturedAt = [DateTime]::UtcNow.ToString('o')
    operatingSystem = [Environment]::OSVersion.VersionString
    helperPerMonitorAwarenessSet = $helperAwarenessSet
    monitors = @([XLDisplayEvidence]::Monitors())
    application = $application
    accessibilityTextScalePercent = Get-ItemPropertyValue -LiteralPath 'HKCU:\Software\Microsoft\Accessibility' -Name TextScaleFactor -ErrorAction SilentlyContinue
    displaySettingsChanged = $false
    scope = 'Read-only OS monitor scale and geometry; no renderer viewport or DPR emulation.'
}
$result | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $OutputPath -Encoding utf8
$result | ConvertTo-Json -Depth 8
