# CI-only benchmark on a disposable hosted Windows desktop, never the user's desktop.
param([string]$Candidate)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Use a GitHub-hosted runner.' }
if (Get-Process -Name Mochi -ErrorAction SilentlyContinue) { throw 'Mochi is already running.' }
$out = Join-Path $env:RUNNER_TEMP 'cursor-benchmark'
New-Item -Path $out -ItemType Directory -Force | Out-Null
$zip = "$out/Mochi.zip"
Invoke-WebRequest 'https://github.com/Coder-Fiora/mochi-cursor/releases/download/v1.2.0/Mochi-1.2.0-Windows-x64.zip' -OutFile $zip
if ((Get-FileHash $zip).Hash -ne '6d2fc790847fbe7c7115cfec00939a4468625b2b43069afbd579035b73dfb56b') {throw 'Unexpected v1.2.0 hash'}
Expand-Archive $zip "$out/old" -Force
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Diagnostics;
using System.Threading;
public class MochiBench {
    [DllImport("kernel32.dll")] static extern bool QueryProcessCycleTime(IntPtr p,out ulong ticks);
    [DllImport("kernel32.dll")] static extern bool QueryThreadCycleTime(IntPtr p,out ulong ticks);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentThread();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr w,out Rect rect);
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int l,t,r,b; }
    static double rate = 0;
    public static void Calibrate(){
        // Counter-based estimate to cross-check coarse scheduler accounting.
        var thread=GetCurrentThread();
        for(int n=0;n<3;n++) {
            ulong t0,t1;
            QueryThreadCycleTime(thread,out t0);
            var clock=Stopwatch.StartNew();
            while(clock.ElapsedMilliseconds<350)Thread.SpinWait(500);
            QueryThreadCycleTime(thread,out t1);
            rate=Math.Max(rate,(t1-t0)/clock.Elapsed.TotalSeconds);
        }
        Console.WriteLine("Busy thread clock {0:F3} GHz",rate/1e9);
    }
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr w);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr w, uint msg, IntPtr wp, IntPtr lp);
    public static void Close() { PostMessage(FindWindow("MochiCursor.Controller.1","Mochi Cursor"),16,IntPtr.Zero,IntPtr.Zero); }
    public static void Run(Process p, string version, string mode, int duration) {
        IntPtr layer=FindWindow("Static","Mochi Cursor");
        int x=GetSystemMetrics(0)/2,y=GetSystemMetrics(1)/2;
        double work=0,commit=0,peak=0; int n=0, step=0;
        p.Refresh();
        ulong c0,c1;
        int left=0,top=0,changes=0;
        double start=p.TotalProcessorTime.TotalSeconds;
        if(!QueryProcessCycleTime(p.Handle,out c0))throw new Exception("No cycle counter");
        Stopwatch watch=Stopwatch.StartNew();
        while(watch.ElapsedMilliseconds<duration) {
            if(mode=="moving") {
                double u=watch.Elapsed.TotalSeconds * 4.5;
                if(!SetCursorPos(x+(int)(180*Math.Cos(u)),y+(int)(126*Math.Sin(u))))throw new Exception("Pointer unavailable");
                step++;
            }
            Rect r;
            if(!GetWindowRect(layer,out r))throw new Exception("No overlay bounds");
            if(r.l!=left || r.t!=top)changes++;
            left=r.l;top=r.t;
            if(watch.ElapsedMilliseconds>=100*n) {
                if(p.HasExited || !IsWindowVisible(layer))throw new Exception("Overlay not visible");
                p.Refresh(); n++;
                work+=p.WorkingSet64; commit+=p.PrivateMemorySize64;
                peak=Math.Max(peak,p.WorkingSet64);
            }
            Thread.Sleep(mode=="moving"?12:40);
        }
        p.Refresh();
        if(!QueryProcessCycleTime(p.Handle,out c1) || c1<=c0)throw new Exception("Missing cycles");
        if(mode=="moving" && changes<120)throw new Exception("Overlay did not follow cursor");
        double busy=100*(c1-c0)/rate/watch.Elapsed.TotalSeconds;
        Console.WriteLine("CYCLES {0} {1} {2:F2}M/sec coreEstimate={3:F3}% machineEstimate={4:F3}% changes={5}",version,mode,(c1-c0)/watch.Elapsed.TotalSeconds/1e6,busy,busy/Environment.ProcessorCount,changes);
        double cpu=100*(p.TotalProcessorTime.TotalSeconds-start)/watch.Elapsed.TotalSeconds;
        Console.WriteLine("RESULT {0} {1} WS={2:F2} peakWS={3:F2} private={4:F2} MiB oneCore={5:F3}% machine={6:F3}% positionUpdates={7} samples={8}",
            version,mode,work/n/1048576,peak/1048576,commit/n/1048576,cpu,cpu/Environment.ProcessorCount,step,n);
    }
}
'@
[MochiBench]::Calibrate()
Write-Host "Logical processors $([Environment]::ProcessorCount)"
$reg='HKCU:\Software\MochiCursor'
if (Test-Path $reg) { throw 'Benchmark requires a clean profile' }
function Measure-Mochi([string]$exe,[string]$version,[int]$eco) {
    New-ItemProperty $reg -Name Eco -Value $eco -PropertyType DWord -Force | Out-Null
    [void][MochiBench]::SetCursorPos(410,350)
    $p=Start-Process $exe -ArgumentList '--startup' -PassThru
    try {
        Start-Sleep -Milliseconds 1600
        [MochiBench]::Run($p,$version,'idle',4500)
        [MochiBench]::Run($p,$version,'moving',8000)
        Start-Sleep -Seconds 13
        [MochiBench]::Run($p,$version,'sleep',9000)
    } finally {
        [MochiBench]::Close()
        if (!$p.WaitForExit(5000)) {$p.Kill()}
    }
}
New-Item $reg | Out-Null
try {
    New-ItemProperty $reg -Name Nap -Value 0 -PropertyType DWord | Out-Null
    Measure-Mochi "$out/old/Mochi/Mochi.exe" 'v1.2.0' 0
    if($Candidate) {
        Measure-Mochi $Candidate 'candidate' 0
        Measure-Mochi $Candidate 'eco' 1
    }
} finally {Remove-Item $reg -Recurse}
