# Probes the worktree's uia.ps1 (and sign-in-box.ps1, Get-Message from ui.ps1) against a harmless test window, then
# against the same window with its UI thread blocked. Never touches Studio Pro.
$ErrorActionPreference = 'Stop'
$wt = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a4299347da90ae66b\plugins\mendix-agentic'
$uia = "$wt\skills\autonomous\scripts\uia.ps1"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$info = Join-Path $dir 'win.txt'; $flag = Join-Path $dir 'block.flag'
Remove-Item $info, $flag -ErrorAction SilentlyContinue
$lockDir = "$env:LOCALAPPDATA"; $before = @(Get-ChildItem $env:TEMP -Filter '*lock*' -ErrorAction SilentlyContinue | ForEach-Object Name)
$win = Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$dir\testwin.ps1",'-Title','"Sign In"','-Info',$info,'-BlockFlag',$flag,'-BlockSec','150' -PassThru -WindowStyle Hidden
for ($i = 0; $i -lt 60 -and -not (Test-Path $info); $i++) { Start-Sleep -Milliseconds 250 }
$wpid, $hwnd = (Get-Content $info).Split(' ')
"test window pid $wpid hwnd $hwnd"
Push-Location C:\Windows   # cwd elsewhere: uia.ps1 must not depend on it
. $uia; . $uia             # twice: a second load (Add-Type UiaFg again) must not fail
Pop-Location
"functions: " + ((Get-Command Find-Uia, Read-Uia, Invoke-Uia, Find-TopMenu, Close-Menu, Get-ForegroundPid, Test-UiaTimeout, Test-UiaGone, Cond, Both | ForEach-Object Name) -join ',')
"ErrorActionPreference after load: $ErrorActionPreference; UiaTries $UiaTries"
# responsive window
$sw = [Diagnostics.Stopwatch]::StartNew()
$tops = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty ([int]$wpid)) 'test windows' { (Read-Uia $_ Name) -eq 'Sign In' })
"top windows of test pid: $($tops.Count) ($([int]$sw.ElapsedMilliseconds) ms); names: $(($tops | ForEach-Object { Read-Uia $_ Name }) -join ',')"
$w = $tops[0]
"hwnd via Read-Uia: $(Read-Uia $w NativeWindowHandle) (type $((Read-Uia $w NativeWindowHandle).GetType().Name)); expected $hwnd"
$msg = Find-Uia $w $Desc (Cond $AE::AutomationIdProperty 'message') 'message' -First
"message -First: type $(if ($msg) { $msg.GetType().Name } else { 'null' }); name '$(Read-Uia $msg Name)'"
$none = Find-Uia $w $Desc (Cond $AE::AutomationIdProperty 'nope') 'nothing' -First
"absent -First is null: $($null -eq $none)"
$noneAll = @(Find-Uia $w $Desc (Cond $AE::AutomationIdProperty 'nope') 'nothing')
"absent all: count $($noneAll.Count)"
$one = Find-Uia $w $Desc (Cond $AE::AutomationIdProperty 'OK') 'ok button'
"one match without @(): type $($one.GetType().Name)"
$r = Read-Uia $w BoundingRectangle; "rect: $r type $($r.GetType().Name)"
"IsValuePatternAvailable on a window (False expected): $(Read-Uia $w IsValuePatternAvailable); null element -> null: $($null -eq (Read-Uia $null Name)); $($null -eq (Read-Uia $w IsValuePatternAvailable))" 
# Get-ForegroundPid vs UIA's read of the same window
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class PF { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); }
'@
$fg = Get-ForegroundPid; $fgU = try { $AE::FromHandle([PF]::GetForegroundWindow()).Current.ProcessId } catch { "err $_" }
"Get-ForegroundPid $fg; UIA says $fgU; process $((Get-Process -Id $fg -ErrorAction SilentlyContinue).ProcessName)"
# Get-Message from ui.ps1 (AST-extracted; ui.ps1 itself not loaded: it takes the input lock)
$ast = [Management.Automation.Language.Parser]::ParseFile("$wt\skills\autonomous\scripts\ui.ps1", [ref]$null, [ref]$null)
foreach ($f in $ast.FindAll({ $args[0] -is [Management.Automation.Language.FunctionDefinitionAst] -and $args[0].Name -in 'Get-Message','Find-In','Find-Button' }, $true)) { . ([scriptblock]::Create($f.Extent.Text)) }
"Get-Message: '$(Get-Message $w)'"
$fi = Find-In $w 'OK' $CT::Button; "Find-In OK: $(Read-Uia $fi Name)"
# sign-in-box.ps1 against the test window (a fake .mpr.lock naming it, -ProcessName powershell)
$mpr = Join-Path $dir 'fake.mpr'; @{ ProcessId = [int]$wpid } | ConvertTo-Json | Set-Content "$mpr.lock"
$sw.Restart(); $sb = & powershell -NoProfile -ExecutionPolicy Bypass -File "$wt\lib\sign-in-box.ps1" -Mpr $mpr -ProcessName powershell -Tree
"sign-in-box responsive ($([int]$sw.ElapsedMilliseconds) ms): $sb"
# now block the window's UI thread for 150 s, and time each read from its own process (capped at 175 s)
Set-Content $flag 'x'; Start-Sleep -Seconds 2
$jobs = @{
  findTop   = { param($uia, $wpid) . $uia; $sw = [Diagnostics.Stopwatch]::StartNew(); try { $n = @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $wpid) 'test windows' { (Read-Uia $_ Name) -ne 'x' } -tries 1).Count; "ok $n" } catch { "threw $($_.Exception.GetType().Name): $($_.Exception.Message)" }; " after $([int]$sw.Elapsed.TotalSeconds) s" }
  findInner = { param($uia, $wpid, $hwnd) . $uia; $sw = [Diagnostics.Stopwatch]::StartNew(); try { $n = @(Find-Uia ($AE::FromHandle([IntPtr][long]$hwnd)) $Desc $Any 'inner' -tries 1).Count; "ok $n" } catch { "threw $($_.Exception.GetType().Name): $($_.Exception.Message)" }; " after $([int]$sw.Elapsed.TotalSeconds) s" }
  fgPid     = { param($uia) . $uia; $sw = [Diagnostics.Stopwatch]::StartNew(); $x = Get-ForegroundPid; "fg $x after $($sw.ElapsedMilliseconds) ms" }
  signIn    = { param($uia, $wpid, $hwnd, $wt, $mpr) $sw = [Diagnostics.Stopwatch]::StartNew(); $o = & powershell -NoProfile -ExecutionPolicy Bypass -File "$wt\lib\sign-in-box.ps1" -Mpr $mpr -ProcessName powershell; "$o after $([int]$sw.Elapsed.TotalSeconds) s" }
}
$started = foreach ($k in $jobs.Keys) { Start-Job -Name $k -ScriptBlock $jobs[$k] -ArgumentList $uia, ([int]$wpid), $hwnd, $wt, $mpr }
$null = Wait-Job $started -Timeout 175
foreach ($j in $started) { "blocked/$($j.Name) [$($j.State)]: $((Receive-Job $j -ErrorAction SilentlyContinue) -join '')" }
$started | Stop-Job -PassThru | Remove-Job -Force
"temp lock files new: $(@(Get-ChildItem $env:TEMP -Filter '*lock*' -ErrorAction SilentlyContinue | ForEach-Object Name | Where-Object { $_ -notin $before }) -join ',')"
Stop-Process -Id $wpid -ErrorAction SilentlyContinue
Remove-Item "$mpr.lock", $info, $flag -ErrorAction SilentlyContinue
