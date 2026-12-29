$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$request = $env:NODESPACE_WALLPAPER_REQUEST | ConvertFrom-Json

# Keep declarations in the Windows SDK's IDesktopWallpaper vtable order.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

[StructLayout(LayoutKind.Sequential)]
public struct MonitorRect {
    public int Left, Top, Right, Bottom;
}

[ComImport, Guid("B92B56A9-8B55-4E14-9A89-0199BBB6F93B"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IDesktopWallpaper {
    [PreserveSig] int SetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitor, [MarshalAs(UnmanagedType.LPWStr)] string file);
    [PreserveSig] int GetWallpaper([MarshalAs(UnmanagedType.LPWStr)] string monitor, [MarshalAs(UnmanagedType.LPWStr)] out string file);
    [PreserveSig] int GetMonitorDevicePathAt(uint index, [MarshalAs(UnmanagedType.LPWStr)] out string monitor);
    [PreserveSig] int GetMonitorDevicePathCount(out uint count);
    [PreserveSig] int GetMonitorRECT([MarshalAs(UnmanagedType.LPWStr)] string monitor, out MonitorRect rect);
    [PreserveSig] int SetBackgroundColor(uint color);
    [PreserveSig] int GetBackgroundColor(out uint color);
    [PreserveSig] int SetPosition(int position);
    [PreserveSig] int GetPosition(out int position);
    [PreserveSig] int SetSlideshow(IntPtr items);
    [PreserveSig] int GetSlideshow(out IntPtr items);
    [PreserveSig] int SetSlideshowOptions(uint options, uint milliseconds);
    [PreserveSig] int GetSlideshowOptions(out uint options, out uint milliseconds);
    [PreserveSig] int AdvanceSlideshow([MarshalAs(UnmanagedType.LPWStr)] string monitor, int direction);
    [PreserveSig] int GetStatus(out uint state);
}

public sealed class WallpaperApi : IDisposable {
    private readonly IDesktopWallpaper service;

    public WallpaperApi() {
        var clsid = new Guid("C2CF3110-460E-4FC1-B9D0-8A1C0C9CC4BD");
        service = (IDesktopWallpaper)Activator.CreateInstance(Type.GetTypeFromCLSID(clsid));
    }
    public uint Count() {
        uint count;
        Marshal.ThrowExceptionForHR(service.GetMonitorDevicePathCount(out count));
        return count;
    }
    public string Monitor(uint index) {
        string monitor;
        Marshal.ThrowExceptionForHR(service.GetMonitorDevicePathAt(index, out monitor));
        return monitor;
    }
    public MonitorRect Bounds(string monitor) {
        MonitorRect rect;
        return service.GetMonitorRECT(monitor, out rect) == 0 ? rect : new MonitorRect();
    }
    public string Read(string monitor) {
        string file;
        Marshal.ThrowExceptionForHR(service.GetWallpaper(monitor, out file));
        return file ?? String.Empty;
    }
    public uint Status() {
        uint status;
        Marshal.ThrowExceptionForHR(service.GetStatus(out status));
        return status;
    }
    public void Write(string monitor, string file) {
        Marshal.ThrowExceptionForHR(service.SetWallpaper(monitor, file));
    }
    public void Dispose() {
        Marshal.ReleaseComObject(service);
    }
}
'@

$service = New-Object WallpaperApi
try {
    $count = $service.Count()
    $displays = @(
        for ($index = 0; $index -lt $count; $index++) {
            $id = $service.Monitor($index)
            $rect = $service.Bounds($id)
            if ($rect.Right -gt $rect.Left -and $rect.Bottom -gt $rect.Top) {
                @{ monitor = $id; width = $rect.Right - $rect.Left; height = $rect.Bottom - $rect.Top }
            }
        }
    )
    $display = if ($request.monitor) {
        $displays | Where-Object { $_.monitor -eq $request.monitor } | Select-Object -First 1
    } elseif ($displays.Count -eq 1) {
        $displays[0]
    }
    if (!$display) {
        @{ displays = $displays.Count; available = $false } | ConvertTo-Json -Compress
        return
    }

    $file = $service.Read($display.monitor)
    $status = $service.Status()
    $background = Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Wallpapers' -Name BackgroundType -ErrorAction SilentlyContinue
    $picture = $status -eq 1 -and ($null -eq $background -or $background.BackgroundType -eq 0)
    if ($request.action -eq 'replace') {
        if ($request.single -and ($displays.Count -ne 1 -or $display.width -ne $request.width -or $display.height -ne $request.height)) {
            @{ changed = $false; available = $false } | ConvertTo-Json -Compress
            return
        }
        $changed = $picture -and $file.Equals([string]$request.expected, [StringComparison]::OrdinalIgnoreCase)
        if ($changed) {
            $service.Write($display.monitor, [string]$request.file)
            if (!$service.Read($display.monitor).Equals([string]$request.file, [StringComparison]::OrdinalIgnoreCase)) {
                throw 'Windows did not report the requested wallpaper after applying it.'
            }
        }
        @{ changed = $changed; available = $true } | ConvertTo-Json -Compress
    } else {
        $display + @{ displays = $displays.Count; available = $true; picture = $picture; file = $file } | ConvertTo-Json -Compress
    }
} finally {
    $service.Dispose()
}
