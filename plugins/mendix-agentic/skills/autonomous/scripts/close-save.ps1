# Asks a Studio Pro to close, answers its own question about unsaved changes on the way, and says how it ended (SPB-301,
# SPB-303). Dot-source it after ui.ps1, which has the look at a window's text and holds the input lock; it defines functions only.
# close-app.ps1, revive.mjs and locked-launch.mjs (closeStep) close through it. It never stops a process.
# The question is "Do you want to save the changes to <document>?", asked once a document that has unsaved changes, or was
# changed through the model service while open in a tab: answered Save, never Discard. No other window is ever answered: not one
# that was open before this asked it to close (a person's), nor a second question about a document already answered Save (that
# save failed). Two boxes are closed, open before or not. Studio Pro's Crash Report, by its window's own close, so nothing is typed in it
# or sent (SPB-306: it comes on a Studio Pro opened beside another, or after one that was stopped, and keeps it from closing). And its
# error box about the debugger, by its Close, once its text shows it is that one (debugger-box.ps1, SPB-325). The request to close goes to the main window found at the start only: a box without an owner is .NET's "main
# window" while it shows, and a request sent to it closes it unread.
# Time: everything the loop itself does asks Windows only, each at most 5 s. A look at a window's text goes through UI Automation,
# which can block for minutes on a busy Studio Pro and can't be cut short, so it runs beside the loop (Start-CloseLook) and is
# left behind when it doesn't come back.
if (-not ('CloseWindows' -as [type])) { Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
public static class CloseWindows {
  public class Win { public long Handle; public string Title; }
  [StructLayout(LayoutKind.Sequential)] struct Placement { public int Length, Flags, Show, MinX, MinY, MaxX, MaxY, Left, Top, Right, Bottom; }
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref Placement p);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr res);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr p, uint code);
  // every visible top-level window of a process, front to back
  public static Win[] Of(int pid) {
    var found = new List<Win>();
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p != (uint)pid || !IsWindowVisible(h)) return true;
      var s = new StringBuilder(300); GetWindowText(h, s, 300); found.Add(new Win { Handle = h.ToInt64(), Title = s.ToString().Trim() }); return true; }, IntPtr.Zero);
    return found.ToArray();
  }
  static long Area(IntPtr h) { var p = new Placement(); p.Length = Marshal.SizeOf(typeof(Placement)); return GetWindowPlacement(h, ref p) ? (long)(p.Right - p.Left) * (p.Bottom - p.Top) : 0; }
  // the main window: main-window.ps1's answer, unless a larger titled window without an owner is open too (then that was a box)
  public static long MainOf(int pid, IntPtr known) {
    IntPtr best = known; long area = known == IntPtr.Zero ? 0 : Area(known);
    foreach (var w in Of(pid)) { var h = new IntPtr(w.Handle); if (w.Title.Length > 0 && GetWindow(h, 4) == IntPtr.Zero && Area(h) > area) { best = h; area = Area(h); } }
    return best.ToInt64();
  }
  // whether the window's thread takes a message (WM_NULL, which does nothing) within ms; one this may not ask (error 5) counts as answering
  public static bool Answers(long h, int ms) { IntPtr r; return SendMessageTimeout(new IntPtr(h), 0, IntPtr.Zero, IntPtr.Zero, 0, (uint)ms, out r) != IntPtr.Zero || Marshal.GetLastWin32Error() == 5; }
  public static bool Enabled(long h) { return IsWindowEnabled(new IntPtr(h)); }
  // a window that can be maximized, as a main window can and a message box can't
  public static bool Maximizable(long h) { return (GetWindowLong(new IntPtr(h), -16) & 0x10000) != 0; }
  public static void End(int code) { TerminateProcess(GetCurrentProcess(), (uint)code); }
}
'@ }
. (Join-Path $PSScriptRoot 'debugger-box.ps1')
# what is printed is read as UTF-8 by the scripts that start this (names of documents and windows)
if ([Console]::IsOutputRedirected) { try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch { } }
$CrashReportStays = "Studio Pro's Crash Report box is still open: close it there with the X in its corner (Send Report isn't needed)"
$SaveAsk = 'Do you want to save the changes to *'
function Get-CloseWindows([int]$id) { [CloseWindows]::Of($id) }
function Get-CloseMain($p) { [CloseWindows]::MainOf($p.Id, [UiaMainWindow]::Of($p.Id, $p.MainWindowHandle)) }
function Send-CloseRequest([long]$main) { $null = [UiaMainWindow]::Close([IntPtr]$main) }   # nothing for one a dialog holds
function Test-CloseAnswers([long]$h) { [CloseWindows]::Answers($h, 5000) }
function Test-CloseEnabled([long]$h) { [CloseWindows]::Enabled($h) }
# The window that came in place of the main one (a splash that has gone): the process's one titled window, when it is no box
function Get-NextMain($p, $wins) { $m = Get-CloseMain $p; $titled = @($wins | Where-Object { $_.Title -and $_.Title -ne 'Notification Stack' }); if ($titled.Count -eq 1 -and $titled[0].Handle -eq $m -and [CloseWindows]::Maximizable($m)) { $m } }
# Closes Studio Pro's Crash Report box unsent, for a script that needs its windows free or has just opened it: what it did, or nothing
# when there was none. Its Yes, No and Send Report are never pressed.
function Close-CrashReport($p) {
  $its = { @(Get-CloseWindows $p.Id | Where-Object { $_.Title -eq 'Crash Report' }) }; $box = & $its
  if (-not $box.Count) { return }
  foreach ($w in $box) { Send-CloseRequest $w.Handle }
  for ($i = 0; $i -lt 10; $i++) { if (-not (& $its).Count) { return "closed Studio Pro's Crash Report box, unsent" }; Start-Sleep -Milliseconds 500 }
  $CrashReportStays
}
# Windows lists only the windows of the session it is asked in, so a Studio Pro open in another one (this run over ssh, say) can't be
# asked or looked at: why, and what to do; nothing when it is in this session.
function Get-OtherSession($p) {
  $here = [Diagnostics.Process]::GetCurrentProcess().SessionId
  if ($null -ne $p.SessionId -and $p.SessionId -ne $here) { "it is open in another Windows session ($($p.SessionId); this runs in $here), where its windows can't be seen or asked to close from here. Nothing was closed or stopped. Run this in that session" }
}
# Why $p isn't the process to close; nothing when it is. Its handle, once read, is kept by $p: from then on its number can't go to
# another process, and HasExited is about this one. $started: the start time it had when it was picked (a file time), when known.
function Get-NotThisProcess($p, [string]$started = '') {
  try { $held = [long]$p.Handle } catch { $held = 0 }
  if (-not $held) { if ($p.HasExited) { return }; return "pid $($p.Id) can't be opened (run as administrator?)" }
  if ($started -and ($p.ProcessName -ne 'studiopro' -or [Math]::Abs($p.StartTime.ToFileTimeUtc() - [long]$started) -gt 1e7)) { "pid $($p.Id) is another process now ($($p.ProcessName), started $($p.StartTime.ToString('HH:mm:ss')))" }
}
# One look, in the worker: reads each window's text into $s.Texts and presses Save on a save question. $s: Texts (handle: text),
# Boxes (handles of the debugger's error box, Close pressed), Docs (document: the handle of its question), Pressing (a press under way), Answered (documents, in order). $ticket.Stop: left behind.
function Invoke-CloseLook($wins, $s, $ticket) {
  foreach ($w in @($wins | Sort-Object { [bool]$_.Before }, { $_.Title -ne 'Question' })) {
    if ($ticket.Stop) { return }
    if ($s.Boxes[$w.Handle] -or ($w.Before -and $s.Texts[$w.Handle] -and -not (Test-DebuggerText $w.Title $s.Texts[$w.Handle]))) { continue }   # only to name it: read once
    try { $el = $AE::FromHandle([IntPtr]$w.Handle); $t = ("$(Get-Message $el)" -replace '\s+', ' ').Trim() } catch { continue }
    $s.Texts[$w.Handle] = $t; if ($s.NamesOnly) { continue }
    if (Test-DebuggerText $w.Title $t) {
      # a press that isn't answered can still have been taken; any other failure is tried again on the next look
      try { $b = Find-Button $el 'Close'; if ($ticket.Stop) { return }; $s.Boxes[$w.Handle] = $true; Press $b 'Close on the debugger''s error box' } catch { if (-not (Test-UiaTimeout $_)) { $s.Boxes.Remove($w.Handle) } }
      continue
    }
    if ($w.Before -or $t -notlike $SaveAsk) { continue }
    $doc = $t -replace '^Do you want to save the changes to (.+?)\?.*$', '$1'
    if ($s.Docs[$doc] -and $s.Docs[$doc] -ne $w.Handle) { continue }
    try {
      $b = Find-Button $el 'Save'; if ($ticket.Stop) { return }
      $s.Pressing = @{ Doc = $doc; Handle = $w.Handle }
      Press $b 'the question''s Save'
      $s.Docs[$doc] = $w.Handle; $s.Answered.Enqueue($doc); $s.Pressing = $null
    } catch { if (-not (Test-UiaTimeout $_)) { $s.Pressing = $null } }   # still open: seen again on the next look
  }
}
# The boxes the worker has pressed Close on, as they are now: it can add one meanwhile, and a table that changes can't be gone through
function Get-PressedBoxes($s) { @($s.Boxes.Clone().Keys) }
# Starts a look beside the caller, in a runspace with the caller's own functions. $null: it is over already (the tests' stand-ins)
function Start-CloseLook($wins, $s, $ticket) {
  if (-not $script:CloseWorker) {
    $iss = [Management.Automation.Runspaces.InitialSessionState]::CreateDefault()
    foreach ($f in Get-ChildItem function:) { $iss.Commands.Add((New-Object Management.Automation.Runspaces.SessionStateFunctionEntry($f.Name, $f.Definition))) }
    $vars = @{ UiaTries = 1; UiaHungWaitSec = 5; UiaState = @{ Deadline = $null } }
    foreach ($n in 'AE', 'Desc', 'Kids', 'Any', 'CT', 'UiaRetryMs', 'UiaHungPollMs', 'UiaTimeoutSec', 'SaveAsk') { $vars[$n] = Get-Variable $n -ValueOnly }
    foreach ($n in $vars.Keys) { $iss.Variables.Add((New-Object Management.Automation.Runspaces.SessionStateVariableEntry($n, $vars[$n], ''))) }
    $script:CloseWorker = [Management.Automation.Runspaces.RunspaceFactory]::CreateRunspace($iss); $script:CloseWorker.Open()
  }
  $ps = [PowerShell]::Create(); $ps.Runspace = $script:CloseWorker
  $null = $ps.AddCommand('Invoke-CloseLook').AddArgument($wins).AddArgument($s).AddArgument($ticket)
  [pscustomobject]@{ Ps = $ps; Run = $ps.BeginInvoke() }
}
# Asks $p to close, again every 15 s while it answers and until a question was answered. Puts out each document answered Save as it
# happens (a string; saved for certain only if it then exits), and last one object:
#   Outcome  Closed; Open (it answers, or did within $Seconds); Silent (its main window took no message for $Seconds, now included);
#            NoWindow (alive, and the windows it had have been gone for $Seconds, so nothing in it can be answered); Unseen (no window of it was ever
#            found: it may be on another desktop, so that says nothing about it)
#   Holding  the titled windows that hold its main window, or are left without it, with their text (Open, and it answers)
#   Seen     for one still open: what was seen, in words
#   Code     its exit code, when it closed and that could be read
#   Reports  how many Crash Report boxes it closed on the way, unsent
#   Debugger how many of the debugger's error boxes it closed on the way
#   DebuggerOpen  that box is open and was left (-AskOnly, or its Close did nothing)
# $Seconds is how long a Studio Pro that answers has to close, and how long one must be silent. Once a question was answered Save,
# the save has until $MaxSeconds from $Since, the limit of it all. -AskOnly: asks once, presses nothing in any window, waits $Seconds,
# and then reads an open Error box, for up to 10 s, only to name the debugger's.
function Close-AnsweringSave($p, [int]$Seconds = 60, [int]$MaxSeconds = 240, $Since = $null, [switch]$AskOnly) {
  $p.Refresh(); $main = Get-CloseMain $p; $before = @{}; foreach ($w in @(Get-CloseWindows $p.Id)) { $before[$w.Handle] = $true }
  $s = [hashtable]::Synchronized(@{ Texts = [hashtable]::Synchronized(@{}); Docs = [hashtable]::Synchronized(@{}); Boxes = [hashtable]::Synchronized(@{}); Pressing = $null; Answered = New-Object 'Collections.Concurrent.ConcurrentQueue[string]' })
  $start = Get-Date; if (-not $Since) { $Since = $start }; $end = ([datetime]$Since).AddSeconds($MaxSeconds)
  $script:CloseWorker = $null; $script:CloseStuck = $false
  $asked = $null; $quiet = $null; $bare = $null; $answersSince = $null; $look = $null; $seen = $null; $ever = $false; $next = $false; $said = @(); $others = @(); $h = 0; $reports = @{}; $debugger = @{}
  while (-not $p.HasExited) {
    $wins = @(Get-CloseWindows $p.Id); $shown = @($wins | ForEach-Object { $_.Handle }); if ($shown.Count) { $ever = $true }
    if (-not $next -and -not $AskOnly -and -not $said.Count -and $main -notin $shown -and $shown.Count -and ($m = Get-NextMain $p $wins)) { $main = $m; $next = $true; $asked = $null }   # asked once more, that one
    $others = @($wins | Where-Object { $_.Title -and $_.Handle -ne $main -and $_.Title -ne 'Notification Stack' }); $sig = $shown -join ' '
    if (-not $AskOnly) {
      foreach ($w in @($others | Where-Object { $_.Title -eq 'Crash Report' -and -not $reports.ContainsKey($_.Handle) })) { Send-CloseRequest $w.Handle; $reports[$w.Handle] = $false }
      # it held the main window, which is asked again once it has gone
      foreach ($k in @($reports.Keys | Where-Object { -not $reports[$_] -and $_ -notin $shown })) { $reports[$k] = $true; if (-not $said.Count) { $asked = $null } }
      foreach ($k in @(Get-PressedBoxes $s | Where-Object { -not $debugger[$_] -and $_ -notin $shown })) { $debugger[$k] = $true; if (-not $said.Count) { $asked = $null } }
    }
    $h = if ($main -in $shown) { $main } elseif ($shown.Count) { $shown[0] } else { 0 }
    $at = Get-Date; $answers = $h -and (Test-CloseAnswers $h); $now = Get-Date
    if ($answers) { $quiet = $bare = $null; if (-not $answersSince) { $answersSince = $now } }
    elseif ($h) { $bare = $answersSince = $null; if (-not $quiet) { $quiet = $at } }
    else { $quiet = $answersSince = $null; if (-not $bare) { $bare = $at } }
    if (-not $asked -or ($answers -and -not $AskOnly -and -not $said.Count -and -not $s.Pressing -and ($now - $asked).TotalSeconds -ge 15)) { if ($main) { Send-CloseRequest $main }; $asked = $now }
    if (-not $AskOnly) {
      if ($look -and $look.Run.IsCompleted) { $seen = $look.Sig; $look.Ps.Dispose(); $look = $null }
      elseif ($look -and $answers -and ($now - $look.At).TotalSeconds -gt 30 -and ($now - $answersSince).TotalSeconds -gt 30) {
        # it answers again and that look still hasn't come back: a new one, in a new worker
        $look.Ticket.Stop = $true; $look = $null; $script:CloseWorker = $null; $script:CloseStuck = $true
      }
      $press = $s.Pressing
      if ($press -and $press.Handle -notin $shown) { $s.Docs[$press.Doc] = $press.Handle; $s.Answered.Enqueue($press.Doc); $s.Pressing = $null }   # its window is gone: it took the press
      elseif ($press -and -not $look) { $s.Pressing = $null }
      $doc = $null; while ($s.Answered.TryDequeue([ref]$doc)) { if ($doc -notin $said) { $said += $doc; $doc } }
      if (-not $look -and $answers -and $others.Count) {
        $ticket = [hashtable]::Synchronized(@{ Stop = $false }); $list = @($others | ForEach-Object { [pscustomobject]@{ Handle = $_.Handle; Title = $_.Title; Before = [bool]$before[$_.Handle] } })
        $run = Start-CloseLook $list $s $ticket
        if ($run) { $look = [pscustomobject]@{ Ps = $run.Ps; Run = $run.Run; Ticket = $ticket; At = $now; Sig = $sig } } else { $seen = $sig }
      }
    }
    $now = Get-Date; if (-not $AskOnly -and $now -ge $end) { break }
    $for = { param($from) $from -and ($now - $from).TotalSeconds -ge $Seconds }
    if ($AskOnly) { if (& $for $start) { break } }
    elseif (-not $said.Count -and -not $s.Pressing -and -not $s.Answered.Count) {
      if ((& $for $quiet) -or (& $for $bare)) { break }
      if ($answers -and (& $for $start) -and (-not $others.Count -or ($seen -eq $sig -and -not $s.Pressing))) { break }
    }
    Start-Sleep -Seconds 1
  }
  if ($look) { $look.Ticket.Stop = $true; if (-not $look.Run.IsCompleted) { $script:CloseStuck = $true } }
  $doc = $null; while ($s.Answered.TryDequeue([ref]$doc)) { if ($doc -notin $said) { $said += $doc; $doc } }
  if ($AskOnly -and $answers -and -not $p.HasExited -and ($errors = @($others | Where-Object { $_.Title -eq 'Error' })).Count) {
    $s.NamesOnly = $true; $ticket = [hashtable]::Synchronized(@{ Stop = $false })
    $run = Start-CloseLook @($errors | ForEach-Object { [pscustomobject]@{ Handle = $_.Handle; Title = $_.Title; Before = $true } }) $s $ticket
    if ($run -and -not $run.Run.AsyncWaitHandle.WaitOne(10000)) { $ticket.Stop = $true; $script:CloseStuck = $true }
  }
  $now = Get-Date; $outcome = 'Open'
  if ($p.HasExited) { $outcome = 'Closed' }
  elseif (-not $ever) { $outcome = 'Unseen' }
  elseif (-not $AskOnly -and $bare -and ($now - $bare).TotalSeconds -ge $Seconds -and -not @(Get-CloseWindows $p.Id).Count) { $outcome = 'NoWindow' }
  elseif (-not $AskOnly -and $quiet -and ($now - $quiet).TotalSeconds -ge $Seconds -and -not (Test-CloseAnswers $h)) { $outcome = if ($p.HasExited) { 'Closed' } else { 'Silent' } }
  $names = @($others | ForEach-Object { $t = "$($s.Texts[$_.Handle])"; if ($t.Length -gt 200) { $t = $t.Substring(0, 200) + '...' }; if ($t) { "$($_.Title): `"$t`"" } else { $_.Title } } | Select-Object -Unique)
  $list = $names -join ', '; $holds = $names.Count -and -not ($main -in $shown -and (Test-CloseEnabled $main)); $ago = { param($from) [int]($now - $from).TotalSeconds }
  $seenAs = if ($outcome -eq 'Unseen') { "no window of it can be seen from here, so what it shows isn't known (it may be on another desktop or in another Windows session)" }
    elseif ($outcome -eq 'NoWindow') { 'it has no window left' } elseif ($outcome -eq 'Silent') { "it doesn't answer" }
    elseif ($bare) { "it has had no window for $(& $ago $bare) s (it may still be saving)" }
    elseif ($quiet) { "it hasn't answered for $(& $ago $quiet) s, too short a time to tell a hang from a long save$(if ($list) { "; open windows: $list" })" }
    elseif ($holds) { "it answers, but a window holds it open ($list)" }
    else { "it answers, and no window holds it (it may still be saving)$(if ($list) { "; also open: $list" })" }
  $code = if ($outcome -eq 'Closed') { try { $p.ExitCode } catch { $null } }
  [pscustomobject]@{ Outcome = $outcome; Holding = @(if ($outcome -eq 'Open' -and -not $quiet -and -not $bare -and $holds) { $names }); Seen = $seenAs; Code = $code; Reports = $(if ($outcome -eq 'Closed') { $reports.Count } else { @($reports.Values | Where-Object { $_ }).Count }); Debugger = $(if ($outcome -eq 'Closed') { $s.Boxes.Count } else { $debugger.Count })
    DebuggerOpen = $outcome -ne 'Closed' -and [bool]@($others | Where-Object { Test-DebuggerText $_.Title "$($s.Texts[$_.Handle])" }).Count }
}
# Before a script ends with Studio Pro left open: PowerShell waits at its end for a look that is still blocked, so then the lock is
# released and this process ended here, with that exit code. Otherwise nothing, and the script ends as usual.
function Exit-LeftOpen([int]$code) { if ($script:CloseStuck) { Exit-UiInputLock; [Console]::Out.Flush(); [CloseWindows]::End($code) } }
