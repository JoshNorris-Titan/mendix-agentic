param([string]$Name,[string]$Mode='long',[string]$At='run up',[string]$Do,[double]$After=2,[switch]$NoRestore,[string]$Min='3')
$S='C:\Users\josh52\AppData\Local\Temp\claude\s\915623424935\scratchpad\spb278-drive'
$real=$env:USERPROFILE; $env:USERPROFILE="$S\home"; $env:LOCALAPPDATA="$S\la"
[IO.File]::WriteAllText("$S\mode",$Mode)
Add-Type @"
using System; using System.Runtime.InteropServices; public static class K {
[DllImport("kernel32.dll")] public static extern bool FreeConsole(); [DllImport("kernel32.dll",SetLastError=true)] public static extern bool AttachConsole(int p); [DllImport("kernel32.dll")] public static extern bool SetConsoleCtrlHandler(IntPtr h,bool a); [DllImport("kernel32.dll")] public static extern bool GenerateConsoleCtrlEvent(int e,int g); [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow(); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,uint m,IntPtr a,IntPtr b);}
"@
$script="$S\repo\planning\tools\prove-hands-off.mjs"; $log="$S\log-$Name.txt"; $err="$S\err-$Name.txt"; $res="$S\res-$Name.txt"; Remove-Item $log,$err,$res -ErrorAction SilentlyContinue
function Say($m){ Add-Content $res "$((Get-Date).ToString('HH:mm:ss')) $m" }
function Mine { @(Get-CimInstance Win32_Process | ? { $_.CommandLine -like '*spb278-drive*' -and $_.ProcessId -ne $PID -and $_.CommandLine -notlike '*drive.ps1*' }) }
[void][K]::SetConsoleCtrlHandler([IntPtr]::Zero,$false)
$p=Start-Process node -ArgumentList "`"$script`"",'99.1.1','--minutes',$Min,'--out',"`"$S\out`"" -PassThru -WindowStyle Hidden -RedirectStandardOutput $log -RedirectStandardError $err
$null=$p.Handle; $t=Get-Date; while(((Get-Date)-$t).TotalSeconds -lt 150 -and -not ((Get-Content $log -Raw -EA SilentlyContinue) -like "*$At*")){ Start-Sleep -Milliseconds 300 }
Start-Sleep -Milliseconds ([int]($After*1000)); $m=Mine
$worker=$m|?{$_.CommandLine -like '*--worker*' -and $_.Name -eq 'node.exe'}|select -First 1; $holder=$m|?{$_.Name -eq 'powershell.exe' -and $_.CommandLine -like '*-Run *'}|select -First 1; $mid=$m|?{$_.Name -eq 'node.exe' -and $_.ProcessId -eq $holder.ParentProcessId}
Say "main $($p.Id) mid $($mid.ProcessId) holder $($holder.ProcessId) worker $($worker.ProcessId); doing $Do"
switch($Do){ 'main'{Stop-Process -Id $p.Id -Force} 'worker'{Stop-Process -Id $worker.ProcessId -Force} 'holder'{Stop-Process -Id $holder.ProcessId -Force} 'mid'{Stop-Process -Id $mid.ProcessId -Force}
 'ctrlc'{[void][K]::FreeConsole();$a=[K]::AttachConsole($p.Id);[void][K]::SetConsoleCtrlHandler([IntPtr]::Zero,$true);Say "attach $a sent $([K]::GenerateConsoleCtrlEvent(0,0))"}
 'close'{[void][K]::FreeConsole();$a=[K]::AttachConsole($p.Id);$w=[K]::GetConsoleWindow();[void][K]::FreeConsole();Say "attach $a posted $([K]::PostMessage($w,0x10,[IntPtr]::Zero,[IntPtr]::Zero))"} }
if(-not $p.WaitForExit(330000)){ Say 'MAIN STILL GOING' } else { Say "main exit $($p.ExitCode)" }
function Look($w){ $l=Mine; Say "$w left: $(($l|%{"$($_.Name) $($_.ProcessId) $($_.CommandLine.Substring(0,[Math]::Min(90,$_.CommandLine.Length)))"}) -join ' | ')"; $j=Get-Content "$S\out\99.1.1-hands-off.json" -Raw|ConvertFrom-Json; Say "$w json $($j.result) | $($j.stopped) | restored: $($j.restored) | min $($j.minutes)"; Say "$w state: $((Get-ChildItem "$S\la\prove-version\99.1.1").Name -join ' '); lock $(Test-Path "$S\home\Mendix\throwaway-99.1.1\.git\index.lock")" }
if($NoRestore){ Look 'end'; return }
if($Do -in 'main','close'){ Start-Sleep -Milliseconds 100 ; Look 'just after' ; Start-Sleep 12; Look 'later' } else { Look 'end' }
$r = & node $script 99.1.1 --restore --out "$S\out" 2>"$S\err2-$Name.txt"; Say "restore exit $LASTEXITCODE : $($r -join ' / ') $(Get-Content "$S\err2-$Name.txt" -Raw)"; Look 'restored'
