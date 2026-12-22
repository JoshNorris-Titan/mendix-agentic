# A Windows question on the screen ("Do you want to allow public and private networks to access this app?") keeps the
# front, so Studio Pro can't be brought forward and its Run menu can't be used (SPB-273). Dot-source it (desktop-state.ps1
# does); it defines functions only. windows-prompt.ps1 looks and sets up; allow-windows-prompt.ps1 presses.
# What a real one showed on 2026-12-22 (Windows 11, studio-box-2):
#   - the window belongs to PickerHost, class Shell_SystemDialog, title "Windows Security". EnumWindows and UI Automation's
#     tree don't list it, but FindWindowEx does; UI Automation reads no text in it.
#   - several wait their turn, each with a PickerHost of its own (4 questions, 4 processes): only the one on show has a size. It isn't always the window in front.
#   - as it opens, Windows writes inbound Block rules named "TCP|UDP Query User{...}<program>" and logs them (event 2097)
#     within 0.3 s of PickerHost's start: that is how the program is known. Allow turns the rules to Allow; Cancel leaves
#     them, and either way Windows doesn't ask about that program again. It stays open after the program has ended.
#   - with an inbound Allow rule for the program made beforehand, Windows doesn't ask.
if (-not ('WinPrompt' -as [type])) { Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class WinPrompt {
  [StructLayout(LayoutKind.Sequential)] struct R { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] struct P { public int x, y; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string cls, string title);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  // the question on show: { window, process id, left, top, right, bottom, dpi, how many such windows that process has },
  // or null when there is none
  public static long[] Find() {
    IntPtr h = IntPtr.Zero; long[] shown = null; var owners = new System.Collections.Generic.List<long>();
    for (int i = 0; i < 100; i++) {
      h = FindWindowExW(IntPtr.Zero, h, "Shell_SystemDialog", null);
      if (h == IntPtr.Zero) break;
      R r; uint p; GetWindowThreadProcessId(h, out p); owners.Add(p);
      if (shown != null || !IsWindowVisible(h) || !GetWindowRect(h, out r) || r.r <= r.l || r.b <= r.t) continue;
      shown = new long[] { h.ToInt64(), p, r.l, r.t, r.r, r.b, GetDpiForWindow(h), 0 };
    }
    if (shown != null) foreach (long o in owners) if (o == shown[1]) shown[7]++;
    return shown;
  }
  public static string Title(long h) { var s = new StringBuilder(300); GetWindowTextW(new IntPtr(h), s, 300); return s.ToString(); }
  public static string Class(long h) { var s = new StringBuilder(300); GetClassNameW(new IntPtr(h), s, 300); return s.ToString(); }
  // the window in front: { window, process id }; zeros when nothing is
  public static long[] Front() { IntPtr h = GetForegroundWindow(); uint p = 0; if (h != IntPtr.Zero) GetWindowThreadProcessId(h, out p); return new long[] { h.ToInt64(), p }; }
  public static long RootAt(int x, int y) { P p; p.x = x; p.y = y; return GetAncestor(WindowFromPoint(p), 2).ToInt64(); }
}
'@ }
# the screen, by name so the tests can stand in for them
function Find-PromptWindow { [WinPrompt]::Find() }
function Get-WindowAt([int]$x, [int]$y) { [WinPrompt]::RootAt($x, $y) }
# when a process started; $null when Windows won't say
function Get-PromptStart([int]$id) {
  try { return (Get-Process -Id $id -ErrorAction Stop).StartTime } catch { }
  try { (Get-CimInstance Win32_Process -Filter "ProcessId=$id" -ErrorAction Stop).CreationDate } catch { $null }
}
# the firewall rules Windows made for its own questions since $from: { At; Program }
function Get-PromptRuleEvents([datetime]$from) {
  try {
    Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Windows Firewall With Advanced Security/Firewall'; StartTime = $from } -ErrorAction Stop |
      ForEach-Object { if ("$($_.Properties[0].Value)" -match '^(TCP|UDP) Query User\{[^}]*\}(.+)$') { [pscustomobject]@{ At = $_.TimeCreated; Program = $Matches[2] } } }
  } catch { }
}
# the one program a question that opened at $start is about; $null when none, or more than one, fits
function Select-PromptProgram($start, $events) {
  if (-not $start) { return $null }
  $fit = @($events | Where-Object { $_ -and $_.At -ge $start.AddSeconds(-1) -and $_.At -le $start.AddSeconds(3) } | ForEach-Object { $_.Program.ToLower() } | Sort-Object -Unique)
  if ($fit.Count -eq 1) { $fit[0] } else { $null }
}
# the question on show: { Handle; Id; Title; Left; Top; Right; Bottom; Dpi; Program }, or $null
function Get-WindowsPrompt {
  $w = Find-PromptWindow
  if (-not $w) { return $null }
  # the program is known only for a question that has a process to itself: with a second window in the same one, the time
  # the process started wouldn't say which of them is on show, and another kind of Windows question isn't the firewall's
  $title = [WinPrompt]::Title($w[0]); $owner = try { (Get-Process -Id $w[1] -ErrorAction Stop).ProcessName } catch { '' }
  $start = if ($w[7] -eq 1 -and $owner -eq 'PickerHost' -and $title -eq 'Windows Security') { Get-PromptStart $w[1] } else { $null }
  $program = if ($start) { Select-PromptProgram $start @(Get-PromptRuleEvents $start.AddSeconds(-1)) } else { $null }
  [pscustomobject]@{ Handle = $w[0]; Id = [int]$w[1]; Title = $title; Left = $w[2]; Top = $w[3]; Right = $w[4]; Bottom = $w[5]; Dpi = $w[6]; Program = $program }
}
# Java and Node only, and only where installing needs an administrator: a java.exe or node.exe anywhere else is Josh's to
# answer (his decision at SPB-273's Gate 1: Claude presses Allow for Java and Node, anything else waits for him)
function Test-PromptAllowed([string]$program) {
  if (-not $program) { return $false }
  $full = try { [IO.Path]::GetFullPath($program) } catch { return $false }
  if ([IO.Path]::GetFileName($full) -notin 'java.exe', 'javaw.exe', 'node.exe') { return $false }
  foreach ($d in $env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:ProgramW6432) { if ($d -and $full.StartsWith($d.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { return $true } }
  $false
}
$script:PromptCommand = Join-Path $PSScriptRoot 'windows-prompt.ps1'
$script:AllowCommand = "powershell -NoProfile -File `"$(Join-Path $PSScriptRoot 'allow-windows-prompt.ps1')`""
# who answers it, and how
function Get-PromptNext($prompt) {
  if (Test-PromptAllowed $prompt.Program) { "It is for Java or Node, which Josh lets Claude allow: run $script:AllowCommand" }
  else { "Only Josh can answer it, on ${env:COMPUTERNAME}: don't press it, close it or keep retrying" }
}
# the one line for a question on show. Its first word is what callers match (Test-NoDesktop, vc.mjs, run.md). $far: how
# far the step had got, which only its caller knows; Assert-Front can come in the middle of one, so it claims nothing
function Get-PromptLine($prompt, [string]$shot = '', [string]$far = '') {
  $about = if ($prompt.Program) { "whether to let $($prompt.Program) through the firewall" } else { "something that couldn't be read" }
  $pic = if ($shot) { " Screenshot: $shot" } else { '' }
  "BLOCKED-BY-PROMPT: a Windows question is open on the screen ('$($prompt.Title)', PickerHost, Shell_SystemDialog), asking $about, so Studio Pro can't be brought to the front.$(if ($far) { " $far." }) $(Get-PromptNext $prompt).$pic"
}
# a picture of the screen for that line; '' when it can't be taken
function Save-PromptShot {
  try {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $path = Join-Path $env:TEMP "windows-prompt-$(Get-Date -Format yyyyMMdd-HHmmss).png"
    $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height
    $g = [Drawing.Graphics]::FromImage($bmp)
    try { $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size); $bmp.Save($path) } finally { $g.Dispose(); $bmp.Dispose() }
    $path
  } catch { '' }
}
# why Studio Pro couldn't be brought to the front: the Windows question on show, else the window that kept the front
function Get-NotInFrontReason([string]$who) {
  $q = Get-WindowsPrompt
  if ($q) { return Get-PromptLine $q (Save-PromptShot) }
  $f = [WinPrompt]::Front()
  if (-not $f[1]) { return "$who is not in the foreground; not acting (no window is in front)" }
  $name = try { (Get-Process -Id $f[1] -ErrorAction Stop).ProcessName } catch { "process $($f[1])" }
  "$who is not in the foreground; not acting (in front: $name, window '$([WinPrompt]::Title($f[0]))', class $([WinPrompt]::Class($f[0])))"
}
# before a step of several clicks (a commit, a pull), which must not start and then stop half way
function Assert-NoWindowsPrompt { $q = Get-WindowsPrompt; if ($q) { throw (Get-PromptLine $q (Save-PromptShot) 'This step did nothing') } }

# ---- the firewall rules that keep Windows from asking ----
# the Java and Node programs installed here that a Mendix app or Studio Pro can run
function Get-AppPrograms {
  $roots = @($env:ProgramFiles, ${env:ProgramFiles(x86)} | Where-Object { $_ })
  $found = foreach ($r in $roots) {
    foreach ($g in '*\*\bin\java.exe', '*\*\bin\javaw.exe', '*\bin\java.exe', '*\bin\javaw.exe', 'nodejs\node.exe', 'Mendix\*\modeler\tools\node\win-x64\node.exe') {
      Get-Item -Path (Join-Path $r $g) -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName } } }
  @($found | Sort-Object -Unique)
}
# one rule as the registry holds it ("v2.10|Action=Block|Active=TRUE|Dir=In|Protocol=6|Profile=Private|App=C:\...|Name=...")
function ConvertFrom-FirewallRule([string]$name, [string]$text) {
  $o = [pscustomobject]@{ Rule = $name; Action = ''; Active = $false; In = $false; Protocol = ''; Profiles = @(); Program = ''; Narrow = $false }
  foreach ($p in $text -split '\|') {
    $k, $v = $p -split '=', 2
    switch ($k) {
      'Action' { $o.Action = $v } 'Active' { $o.Active = $v -eq 'TRUE' } 'Dir' { $o.In = $v -eq 'In' } 'Protocol' { $o.Protocol = $v }
      'Profile' { $o.Profiles += $v } 'App' { $o.Program = [Environment]::ExpandEnvironmentVariables($v) }
      { $_ -match '^(LPort|RPort|LA4|LA6|RA4|RA6|LPort2_10|RPort2_10|IF|IFType|Svc)$' } { $o.Narrow = $true }
    }
  }
  $o
}
# readable without administrator rights, and at once (Get-NetFirewallRule takes seconds)
function Get-ProgramRules {
  $k = Get-Item 'HKLM:\SYSTEM\CurrentControlSet\Services\SharedAccess\Parameters\FirewallPolicy\FirewallRules' -ErrorAction Stop
  foreach ($n in $k.GetValueNames()) { $t = "$($k.GetValue($n))"; if ($t -match '\|App=[^|]*\\(java|javaw|node)\.exe\|') { ConvertFrom-FirewallRule $n $t } }
}
# the firewall profiles of the networks this machine is on ('Private', 'Domain', 'Public'); 'Private' when Windows doesn't say
function Get-ActiveProfiles {
  $on = @(try { Get-NetConnectionProfile -ErrorAction Stop | ForEach-Object { "$($_.NetworkCategory)" -replace '^DomainAuthenticated$', 'Domain' } } catch { }) | Sort-Object -Unique
  if ($on) { @($on) } else { @('Private') }
}
# On one kind of network: 'allowed'  Windows won't ask;  'blocked'  Windows won't ask either (someone pressed Cancel, or a
# rule says so);  'asks'
function Get-ProgramState([string]$program, $rules, [string]$network = 'Private') {
  $mine = @($rules | Where-Object { $_.Active -and $_.In -and -not $_.Narrow -and $_.Program -eq $program -and (-not $_.Profiles.Count -or $_.Profiles -contains $network) -and $_.Protocol -in '', '6' })
  if ($mine | Where-Object { $_.Action -eq 'Block' }) { return 'blocked' }
  if ($mine | Where-Object { $_.Action -eq 'Allow' }) { return 'allowed' }
  'asks'
}
# the installed programs Windows would still ask about
# (judged by private networks, as rules and set-up are, so what they settle stays settled; a public one is said by rules)
function Get-ProgramsThatAsk { $rules = @(Get-ProgramRules); @(Get-AppPrograms | Where-Object { (Get-ProgramState $_ $rules) -eq 'asks' }) }
