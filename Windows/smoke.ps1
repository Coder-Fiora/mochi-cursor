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
    public static extern bool PostMessage(IntPtr window,uint msg,IntPtr w,IntPtr l);
}
'@
if (![MochiSmoke]::Exists('Shell_TrayWnd')) {
    Write-Host 'No Explorer notification area on this runner. Only native --verify is available.'
    exit 0
}
if ([MochiSmoke]::Exists('MochiCursor.Controller.1')) { throw 'Exit the running instance before the smoke test' }
$root = Split-Path $PSScriptRoot -Parent
$exe = Join-Path $root '.build/windows/unpacked/Mochi/Mochi.exe'
$process = Start-Process -PassThru -FilePath $exe -ArgumentList '--startup'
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
    if (![MochiSmoke]::IsWindowVisible($overlay)) { throw 'Cat overlay never became visible' }
    Write-Host 'PASS normal startup, tray registration and visible overlay'
    # Simulate the tray left-button notification, then the registered hotkey notification.
    if (![MochiSmoke]::PostMessage($controller,0x8001,1,0x202)) { throw 'Tray notification failed' }
    Start-Sleep -Milliseconds 500
    if ([MochiSmoke]::IsWindowVisible($overlay)) { throw 'Pause failed' }
    if (![MochiSmoke]::PostMessage($controller,0x312,1,0)) { throw 'Hotkey notification failed' }
    Start-Sleep -Milliseconds 800
    if (![MochiSmoke]::IsWindowVisible($overlay)) { throw 'Resume failed' }
    Write-Host 'PASS pause, resume'
    $null = [MochiSmoke]::PostMessage($controller,0x10,0,0)
    if (!$process.WaitForExit(7000) -or $process.ExitCode -ne 0) { throw 'Exit failed' }
    Write-Host 'PASS clean exit'
} finally {
    if (!$process.HasExited) { $process.Kill() }
}
