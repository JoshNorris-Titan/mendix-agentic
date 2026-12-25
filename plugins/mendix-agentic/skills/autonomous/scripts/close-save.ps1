# Asks a Studio Pro to close and answers its own question about unsaved changes on the way (SPB-301, SPB-303). Dot-source it
# after ui.ps1, which has the look at its windows and holds the input lock; it defines functions only. close-app.ps1,
# revive.mjs and locked-launch.mjs (closeStep) close through it.
# The question is "Do you want to save the changes to <document>?", asked once a document that has unsaved changes, or was
# changed through the model service while open in a tab: answered Save, never Discard. No other window is ever answered. Only a
# question that came after this asked it to close; one that was open before is a person's, and is left.
if (-not ('CloseWindows' -as [type])) { Add-Type @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices; using System.Text;
// asked of Windows only, so a Studio Pro that doesn't answer can't hold the caller
public static class CloseWindows {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  // the titles of a process's other visible windows
  public static string[] Others(int pid, IntPtr main) {
    var found = new List<string>();
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p != (uint)pid || h == main || !IsWindowVisible(h)) return true;
      var s = new StringBuilder(300); GetWindowText(h, s, 300); if (s.Length > 0 && s.ToString() != "Notification Stack") found.Add(s.ToString()); return true; }, IntPtr.Zero);
    return found.ToArray();
  }
  // held by a dialog, as Windows does it: the window takes no input
  public static bool Held(IntPtr h) { return h != IntPtr.Zero && !IsWindowEnabled(h); }
}
'@ }
$SaveAsk = 'Do you want to save the changes to *'
# The save question open now: $null when there is none, or when Studio Pro doesn't answer UI Automation in time (then it isn't
# looked for again: the close goes on as if it weren't there). -Quick, for a Studio Pro that may hang: it is only looked for
# when Windows says Studio Pro responds and shows another window, since a look at a frozen one costs about 75 s; one that is
# only busy is looked at again the next time.
function Get-SaveQuestion($p, [switch]$Quick) {
  if ($script:CloseBlind -or $p.HasExited) { return }
  if (-not $Quick) { $UiaHungWaitSec = $UiaTimeoutSec }
  elseif ([UiaHung]::Count($p.Id) -or -not [CloseWindows]::Others($p.Id, $p.MainWindowHandle).Count) { return }
  try { foreach ($d in @(Get-Dialogs $p)) { $m = "$(Get-Message $d)" -replace '\s+', ' '; if ($m -like $SaveAsk) { return [pscustomobject]@{ Window = $d; Text = $m.Trim() } } } }
  catch { if ((Test-UiaTimeout $_) -and -not ($Quick -and ($g = Test-UiaGaveUp $_) -and $g.Hung)) { $script:CloseBlind = $true } }   # anything else: Studio Pro is closing, or not ready yet
}
# Asks $p to close, again every 15 s, for $Seconds. An answered question gives the save $SaveSeconds more from that answer, never
# past $MaxSeconds in all. -AskOnly: asks once and answers nothing. Returns { Answered; Held; Open }: the documents
# answered Save (saved for certain only if it then exits), whether it still answers but a window holds it open (-Quick), and
# the titles of its other windows then.
function Close-AnsweringSave($p, [int]$Seconds, [int]$SaveSeconds = 0, [int]$MaxSeconds = 0, [switch]$Quick, [switch]$AskOnly) {
  if ($Quick) { $UiaTries = 1; $UiaHungWaitSec = 5 }   # for every look and press below
  $script:CloseBlind = $false; $answered = @(); $held = $false; $open = @(); $p.Refresh()
  $theirs = -not $AskOnly -and [bool](Get-SaveQuestion $p -Quick:$Quick)
  $start = Get-Date; $deadline = $start.AddSeconds($Seconds); $asked = [datetime]::MinValue
  do {
    if (((Get-Date) - $asked).TotalSeconds -ge 15 -and -not ($AskOnly -and $asked -ne [datetime]::MinValue)) { $p.Refresh(); $null = $p.CloseMainWindow(); $asked = Get-Date }
    Start-Sleep -Seconds 2
    if (-not $theirs -and -not $AskOnly -and ($q = Get-SaveQuestion $p -Quick:$Quick)) {
      try {
        Press (Find-Button $q.Window 'Save') 'the question''s Save'; $answered += ($q.Text -replace '^Do you want to save the changes to (.+?)\?.*$', '$1')
        if ($SaveSeconds) { $to = (Get-Date).AddSeconds($SaveSeconds); $cap = $start.AddSeconds($MaxSeconds); if ($to -gt $cap) { $to = $cap }; if ($to -gt $deadline) { $deadline = $to } }
      } catch {}   # still open: seen again on the next round
    }
  } until ($p.HasExited -or (Get-Date) -gt $deadline)
  if ($Quick -and -not $p.HasExited) {
    $p.Refresh(); $open = @([CloseWindows]::Others($p.Id, $p.MainWindowHandle) | Select-Object -Unique)
    $held = -not $script:CloseBlind -and -not [UiaHung]::Count($p.Id) -and [CloseWindows]::Held($p.MainWindowHandle)
  }
  [pscustomobject]@{ Answered = @($answered | Select-Object -Unique); Held = $held; Open = $open }
}
