# Run only on a clean interactive Windows test desktop. Messages are sent to
# this process's own app windows; no system keyboard or mouse events are injected.
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class MochiSmoke {
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    public static extern IntPtr FindWindow(string cls,string caption);
    [DllImport("user32.dll", EntryPoint="FindWindowW", CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern IntPtr FindByClass(string cls, IntPtr title);
    public static bool Exists(string cls) { return FindByClass(cls, IntPtr.Zero)!=IntPtr.Zero; }
    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr window,out uint pid);
    [DllImport("user32.dll")]
    static extern bool PostMessage(IntPtr window,uint msg,IntPtr w,IntPtr l);
    public static bool Post(IntPtr window,uint msg,int w,int l) { return PostMessage(window,msg,new IntPtr(w),new IntPtr(l)); }
    [StructLayout(LayoutKind.Sequential)] public struct Cursor { public int size,flags; public IntPtr handle; public int x,y; }
    [DllImport("user32.dll")] public static extern bool GetCursorInfo(ref Cursor ci);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out long point);
    public static int PointerStatus() {
        Cursor ci=new Cursor();
        ci.size=Marshal.SizeOf(typeof(Cursor));
        long pos;
        if(!GetCursorPos(out pos))return -2;
        return GetCursorInfo(ref ci)?ci.flags:-1;
    }
}
'@
if (![MochiSmoke]::Exists('Shell_TrayWnd')) {
    Write-Host 'No Explorer notification area on this runner. Only native --verify is available.'
    exit 0
}
if ([MochiSmoke]::Exists('MochiCursor.Controller.1')) { throw 'Exit the running instance before the smoke test' }
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root '.build/windows/unpacked/Mochi/Mochi.exe'
$pointer = [MochiSmoke]::PointerStatus()
Write-Host "Cursor flags $pointer (-2 means no accessible pointer, 0 means hidden, 1 means visible)"
$mode = if ($pointer -eq -2 -or $pointer -eq 2) { '--desktop-test' } else { '--startup' }
Write-Host "Testing $mode"
$process = Start-Process -PassThru -FilePath $exe -ArgumentList $mode
try {
    for ($n=0; $n -lt 100; $n++) {
        Start-Sleep -Milliseconds 100
        if ($process.HasExited) { throw "Startup failed ($($process.ExitCode))" }
        $controller = [MochiSmoke]::FindWindow('MochiCursor.Controller.1','Mochi Cursor')
        $overlay = [MochiSmoke]::FindWindow('Static','Mochi Cursor')
        if ($controller -ne [IntPtr]::Zero -and $overlay -ne [IntPtr]::Zero -and [MochiSmoke]::IsWindowVisible($overlay)) { break }
    }
    foreach ($handle in @($controller,$overlay)) {
        [uint32]$ownerId = 0
        $null = [MochiSmoke]::GetWindowThreadProcessId($handle,[ref]$ownerId)
        if ($ownerId -ne $process.Id) { throw 'Expected app window missing' }
    }
    if (![MochiSmoke]::IsWindowVisible($overlay)) {
        Write-Host "Pointer state at timeout $([MochiSmoke]::PointerStatus())"
        Write-Host "Startup window title $($process.MainWindowTitle)"
        throw 'Cat overlay never became visible'
    }
    Write-Host "PASS $mode launch, tray registration and visible overlay"
    # Simulate the tray left-button notification, then the registered hotkey notification.
    if (![MochiSmoke]::Post($controller,0x8001,1,0x202)) { throw 'Tray notification failed' }
    Start-Sleep -Milliseconds 500
    if ([MochiSmoke]::IsWindowVisible($overlay)) { throw 'Pause failed' }
    if (![MochiSmoke]::Post($controller,0x312,1,0)) { throw 'Hotkey notification failed' }
    Start-Sleep -Milliseconds 800
    if (![MochiSmoke]::IsWindowVisible($overlay)) { throw 'Resume failed' }
    Write-Host 'PASS pause, resume'
    $null = [MochiSmoke]::Post($controller,0x10,0,0)
    if (!$process.WaitForExit(7000) -or $process.ExitCode -ne 0) { throw 'Exit failed' }
    Write-Host 'PASS clean exit'
} finally {
    if (!$process.HasExited) { $process.Kill() }
}
