# SPB-118 spike: can one UI Automation search be given a hard time limit, without suspending any process?
# A stand-in window (a PowerShell process of this script's own) stops answering because its UI thread sleeps for
# -HangSeconds: a hung window, the state a busy Studio Pro is in, with no process suspended. The window is shown without
# being activated, and the machine's input lock is held throughout so no other agent's UI step runs meanwhile.
# Against it, timed:
#   A  the managed client the scripts use (System.Windows.Automation): FindAll(Descendants, True) with nothing changed
#   B  the same call on a worker runspace, abandoned after -AbandonSeconds (the caller's own limit)
#   C  UI Automation's COM client (IUIAutomation2, "UIA3") with TransactionTimeout and ConnectionTimeout set to
#      -LimitMs: FindAll(Descendants, True)
# Usage: powershell -NoProfile -File hard-timeout-experiment.ps1 -InputLock <path to input-lock.ps1> -Interop <Interop.UIAutomationClient.dll>
param([Parameter(Mandatory)][string]$InputLock, [Parameter(Mandatory)][string]$Interop, [int]$HangSeconds = 150,
      [int]$AbandonSeconds = 5, [int]$LimitMs = 3000)
$ErrorActionPreference = 'Stop'
. $InputLock
Assert-UiInputLock
$child = $null
try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $AE = [Windows.Automation.AutomationElement]; $Desc = [Windows.Automation.TreeScope]::Descendants; $Any = [Windows.Automation.Condition]::TrueCondition
  # the stand-in: a form with a few controls, shown without activation, answering for a moment, then its UI thread sleeps
  $standIn = @"
Add-Type -AssemblyName System.Windows.Forms
Add-Type 'using System; using System.Runtime.InteropServices; public static class SW { [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); }'
`$f = New-Object Windows.Forms.Form; `$f.Text = 'SPB-118 hung stand-in'; `$f.ShowInTaskbar = `$false
1..5 | ForEach-Object { `$b = New-Object Windows.Forms.Button; `$b.Text = "B`$_"; `$b.Top = 30 * `$_; `$f.Controls.Add(`$b) }
[void][SW]::ShowWindow(`$f.Handle, 4)
`$t = [DateTime]::Now.AddSeconds(3); while ([DateTime]::Now -lt `$t) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 20 }
[Console]::Out.WriteLine('hwnd ' + `$f.Handle); [Console]::Out.Flush()
`$t = [DateTime]::Now.AddSeconds(4); while ([DateTime]::Now -lt `$t) { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 20 }
[Console]::Out.WriteLine('hanging'); [Console]::Out.Flush()
[Threading.Thread]::Sleep($HangSeconds * 1000)
"@
  $psi = New-Object Diagnostics.ProcessStartInfo 'powershell.exe', "-NoProfile -NonInteractive -EncodedCommand $([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($standIn)))"
  $psi.UseShellExecute = $false; $psi.RedirectStandardOutput = $true; $psi.CreateNoWindow = $true
  $child = [Diagnostics.Process]::Start($psi)
  $hwnd = [IntPtr]([long](($child.StandardOutput.ReadLine()) -replace '^hwnd ', ''))
  "stand-in: pid $($child.Id), window $hwnd"
  $el = $AE::FromHandle($hwnd)
  "while it answers: managed FindAll gives $(@($el.FindAll($Desc, $Any)).Count) elements"
  # UIA3, set up while the window answers
  [void][Reflection.Assembly]::LoadFrom($Interop)
  Add-Type -ReferencedAssemblies $Interop -TypeDefinition @'
using System; using System.Diagnostics; using UIAutomationClient;
public static class Uia3Probe {
  static IUIAutomationElement Last; static CUIAutomation8 LastU;
  public static string FindAgain() { var sw = Stopwatch.StartNew(); try { var all = Last.FindAll(TreeScope.TreeScope_Descendants, LastU.CreateTrueCondition()); return "found " + all.Length + " after " + sw.ElapsedMilliseconds + " ms"; } catch (Exception e) { return "threw after " + sw.ElapsedMilliseconds + " ms: 0x" + e.HResult.ToString("X8") + " " + e.Message.Split((char)10)[0]; } }
  public static string Find(IntPtr h, uint limitMs) {
    var u = new CUIAutomation8();
    var u2 = (IUIAutomation2)u;
    u2.ConnectionTimeout = limitMs; u2.TransactionTimeout = limitMs;
    var sw = Stopwatch.StartNew();
    IUIAutomationElement el;
    try { el = u.ElementFromHandle(h); Last = el; LastU = u; } catch (Exception e) { return "ElementFromHandle threw after " + sw.ElapsedMilliseconds + " ms: 0x" + e.HResult.ToString("X8") + " " + e.Message.Split((char)10)[0]; }
    sw.Restart();
    try { var all = el.FindAll(TreeScope.TreeScope_Descendants, u.CreateTrueCondition()); return "found " + all.Length + " after " + sw.ElapsedMilliseconds + " ms"; }
    catch (Exception e) { return "threw after " + sw.ElapsedMilliseconds + " ms: " + e.GetType().FullName + " 0x" + e.HResult.ToString("X8") + " " + e.Message.Split('\n')[0]; }
  }
  public static string Defaults() { var u2 = (IUIAutomation2)new CUIAutomation8(); return "defaults: ConnectionTimeout " + u2.ConnectionTimeout + " ms, TransactionTimeout " + u2.TransactionTimeout + " ms"; }
}
'@
  "UIA3 $([Uia3Probe]::Defaults())"
  "UIA3 while it answers, limit $LimitMs ms: $([Uia3Probe]::Find($hwnd, [uint32]$LimitMs))"
  [void]$child.StandardOutput.ReadLine()   # 'hanging'
  Start-Sleep -Milliseconds 500
  $t0 = Get-Date
  "-- the stand-in's UI thread now sleeps $HangSeconds s (the process runs; nothing is suspended)"
  # C first: it should end soon
  "C  UIA3, limit $LimitMs ms, FindAll on the element taken while it answered: $([Uia3Probe]::FindAgain())"
  "C2 UIA3, limit $LimitMs ms, the window looked up afresh: $([Uia3Probe]::Find($hwnd, [uint32]$LimitMs))"
  # B: the managed call on a worker runspace, abandoned
  $ps = [PowerShell]::Create()
  [void]$ps.AddScript({ param($h) Add-Type -AssemblyName UIAutomationClient; $sw = [Diagnostics.Stopwatch]::StartNew(); try { $n = @([Windows.Automation.AutomationElement]::FromHandle($h).FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition)).Count; "found $n after $($sw.ElapsedMilliseconds) ms" } catch { "threw after $($sw.ElapsedMilliseconds) ms: $($_.Exception.InnerException.GetType().FullName) $($_.Exception.Message)" } }).AddArgument($hwnd)
  $sw = [Diagnostics.Stopwatch]::StartNew(); $h = $ps.BeginInvoke()
  $done = $h.AsyncWaitHandle.WaitOne($AbandonSeconds * 1000)
  "B  managed FindAll on a worker, waited at most $AbandonSeconds s: $(if ($done) { "it finished: $($ps.EndInvoke($h))" } else { "abandoned after $($sw.ElapsedMilliseconds) ms; the caller goes on (the worker keeps waiting in the background)" })"
  # A: the managed call as the scripts make it
  $sw = [Diagnostics.Stopwatch]::StartNew()
  try { $n = @($el.FindAll($Desc, $Any)).Count; "A  managed FindAll: found $n after $($sw.ElapsedMilliseconds) ms" }
  catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; "A  managed FindAll: threw after $($sw.ElapsedMilliseconds) ms: $($e.GetType().FullName) 0x$($e.HResult.ToString('X8')) $($e.Message)" }
  if (-not $done) { $sw2 = [Diagnostics.Stopwatch]::StartNew(); [void]$h.AsyncWaitHandle.WaitOne(); "B' the abandoned worker itself ended $([int]((Get-Date) - $t0).TotalSeconds) s after the hang began: $($ps.EndInvoke($h))" }
  $ps.Dispose()
  "stand-in still running (never suspended): $(-not $child.HasExited)"
} finally {
  if ($child -and -not $child.HasExited) { $child.Kill() }   # the stand-in this script started, nothing else
  Exit-UiInputLock
}
