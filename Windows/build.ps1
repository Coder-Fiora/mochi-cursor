$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$out = Join-Path $root '.build/windows'
cmake -S $PSScriptRoot -B $out -A x64
if ($LASTEXITCODE) { throw 'CMake configuration failed' }
cmake --build $out --target Mochi --config Release --parallel
if ($LASTEXITCODE) { throw 'Mochi compilation failed' }
$dist = Join-Path $out 'Mochi'
New-Item $dist -ItemType Directory -Force | Out-Null
Copy-Item "$out/Release/Mochi.exe","$out/LICENSE.txt","$PSScriptRoot/README.txt" $dist -Force
$zip = Join-Path $out 'Mochi-1.3.2-Windows-x64.zip'
Compress-Archive -Path $dist -DestinationPath $zip -Force
$test = Join-Path $out 'unpacked'
Expand-Archive -Path $zip -DestinationPath $test -Force
Remove-Item "$out/verify.txt","$out/preview.png" -Force -ErrorAction SilentlyContinue
$p = Start-Process -FilePath "$test/Mochi/Mochi.exe" -ArgumentList '--verify' -WorkingDirectory $out -PassThru
if (!$p.WaitForExit(90000)) { $p.Kill(); throw 'Verification timeout' }
if (Test-Path "$out/verify.txt") { Get-Content "$out/verify.txt" }
if ($p.ExitCode -ne 0 -or !(Test-Path "$out/preview.png")) { throw "Verification failed ($($p.ExitCode))" }
Get-FileHash $zip
