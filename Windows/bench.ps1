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
        double start=p.TotalProcessorTime.TotalSeconds;
        Stopwatch watch=Stopwatch.StartNew();
        while(watch.ElapsedMilliseconds<duration) {
            if(mode=="moving") {
                double u=watch.Elapsed.TotalSeconds * 4.5;
                if(!SetCursorPos(x+(int)(180*Math.Cos(u)),y+(int)(126*Math.Sin(u))))throw new Exception("Pointer unavailable");
                step++;
            }
            if(watch.ElapsedMilliseconds>=100*n) {
                if(p.HasExited || !IsWindowVisible(layer))throw new Exception("Overlay not visible");
                p.Refresh(); n++;
                work+=p.WorkingSet64; commit+=p.PrivateMemorySize64;
                peak=Math.Max(peak,p.WorkingSet64);
            }
            Thread.Sleep(mode=="moving"?12:40);
        }
        p.Refresh();
        double cpu=100*(p.TotalProcessorTime.TotalSeconds-start)/watch.Elapsed.TotalSeconds;
        Console.WriteLine("RESULT {0} {1} WS={2:F2} peakWS={3:F2} private={4:F2} MiB oneCore={5:F3}% machine={6:F3}% positionUpdates={7} samples={8}",
            version,mode,work/n/1048576,peak/1048576,commit/n/1048576,cpu,cpu/Environment.ProcessorCount,step,n);
    }
}
'@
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
