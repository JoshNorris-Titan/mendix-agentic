# SPB-225 spike: what would moving Find-Uia to UI Automation's COM client (UIA3, IUIAutomation2 with
# TransactionTimeout / ConnectionTimeout) cost? Measured against test windows of this script's own only (WPF, as Studio
# Pro is, small and large, and a WinForms one for Win32 controls); never Studio Pro. Nothing is clicked, typed, focused
# or suspended; a "blocked" window's UI thread sleeps.
#  1. Getting the COM interop without the Windows SDK: generated at run time from UIAutomationCore.dll's own type library
#  2. Speed: FindAll(Descendants, True) and the top-level windows of a process, managed vs UIA3, 7 runs each, median
#  3. What each finds: the (control type, name, automation id) lists compared
#  4. A blocked WPF window: managed vs UIA3 with a 3 s limit (does UIA3 fail where managed gives an empty answer?)
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File uia3-cost.ps1 -Fixture <plugin>\test\fixtures\blocked-wpf-window.ps1
param([Parameter(Mandatory)][string]$Fixture, [int]$Runs = 7, [int]$LimitMs = 3000)
$ErrorActionPreference = 'Stop'
$tmp = Join-Path $env:TEMP "spb225-$PID"; New-Item -ItemType Directory -Force $tmp | Out-Null
$started = @()
function Wait-Info($info) { for ($i = 0; $i -lt 120 -and -not (Test-Path $info); $i++) { Start-Sleep -Milliseconds 250 }; $p, $h = (Get-Content $info).Split(' '); [pscustomobject]@{ Pid = [int]$p; Hwnd = [IntPtr][long]$h } }
function Start-Win([string]$name, [string]$script) {
  $info = Join-Path $tmp "$name.info"
  $file = Join-Path $tmp "$name.ps1"; Set-Content $file $script
  $pr = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$file`"", "`"$info`"" -PassThru -WindowStyle Hidden
  $script:started += $pr
  Wait-Info $info
}
try {
  "== SPB-225 UIA3 cost spike, $(Get-Date -Format 'yyyy-MM-dd HH:mm'), $env:COMPUTERNAME, Windows $([Environment]::OSVersion.Version), PowerShell $($PSVersionTable.PSVersion), CLR $([Environment]::Version)"
  # 1. the interop, generated from the type library in Windows' own UIAutomationCore.dll
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  Add-Type @'
using System; using System.Reflection; using System.Runtime.InteropServices;
public static class TlbGen {
  [DllImport("oleaut32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void LoadTypeLibEx(string file, int kind, [MarshalAs(UnmanagedType.Interface)] out object lib);
  class Sink : ITypeLibImporterNotifySink { public void ReportEvent(ImporterEventKind k, int c, string m) { } public Assembly ResolveRef(object t) { return null; } }
  public static string Make(string dll, string outPath) {
    object lib; LoadTypeLibEx(dll, 2, out lib);
    var ab = new TypeLibConverter().ConvertTypeLibToAssembly(lib, outPath, TypeLibImporterFlags.None, new Sink(), null, null, "UIAutomationClient", null);
    ab.Save(System.IO.Path.GetFileName(outPath));
    return outPath;
  }
}
'@
  $interop = Join-Path $tmp 'Interop.UIAutomationClient.dll'
  $sw = [Diagnostics.Stopwatch]::StartNew()
  Push-Location $tmp; try { [void][TlbGen]::Make("$env:windir\System32\UIAutomationCore.dll", $interop) } finally { Pop-Location }
  "1. interop generated from $env:windir\System32\UIAutomationCore.dll's type library in $($sw.ElapsedMilliseconds) ms: $([int]((Get-Item $interop).Length / 1KB)) KB (no Windows SDK needed; the SDK's copy is in UIAVerify)"
  [void][Reflection.Assembly]::LoadFrom($interop)
  Add-Type -ReferencedAssemblies $interop, UIAutomationClient, UIAutomationTypes, WindowsBase -TypeDefinition @'
using System; using System.Collections.Generic; using System.Diagnostics; using System.Linq;
using M = System.Windows.Automation;
using UIAutomationClient;
public static class Cmp {
  static CUIAutomation8 U(uint ms) { var u = new CUIAutomation8(); var u2 = (IUIAutomation2)u; u2.ConnectionTimeout = ms; u2.TransactionTimeout = ms; return u; }
  // the (control type id, name, automation id) of each element, as one line
  public static List<string> Managed(IntPtr h) {
    var all = M.AutomationElement.FromHandle(h).FindAll(M.TreeScope.Descendants, M.Condition.TrueCondition);
    var r = new List<string>(); foreach (M.AutomationElement e in all) r.Add(e.Current.ControlType.Id + "|" + e.Current.Name + "|" + e.Current.AutomationId); return r;
  }
  public static List<string> Uia3(IntPtr h, uint ms) {
    var u = U(ms);
    // what Find-Uia would need: names, types and ids read in the same round trip (a cache request), not one call each
    var cr = u.CreateCacheRequest(); cr.AddProperty(30003); cr.AddProperty(30005); cr.AddProperty(30011);
    var all = u.ElementFromHandle(h).FindAllBuildCache(TreeScope.TreeScope_Descendants, u.CreateTrueCondition(), cr);
    var r = new List<string>(); for (int i = 0; i < all.Length; i++) { var e = all.GetElement(i); r.Add(e.CachedControlType + "|" + e.CachedName + "|" + e.CachedAutomationId); } return r;
  }
  public static List<string> Uia3NoCache(IntPtr h, uint ms) {
    var u = U(ms);
    var all = u.ElementFromHandle(h).FindAll(TreeScope.TreeScope_Descendants, u.CreateTrueCondition());
    var r = new List<string>(); for (int i = 0; i < all.Length; i++) { var e = all.GetElement(i); r.Add(e.CurrentControlType + "|" + e.CurrentName + "|" + e.CurrentAutomationId); } return r;
  }
  public static int ManagedTop(int pid) { return M.AutomationElement.RootElement.FindAll(M.TreeScope.Children, new M.PropertyCondition(M.AutomationElement.ProcessIdProperty, pid)).Count; }
  public static int Uia3Top(int pid, uint ms) { var u = U(ms); return u.GetRootElement().FindAll(TreeScope.TreeScope_Children, u.CreatePropertyCondition(30002, pid)).Length; }
  public static object Run(string kind, IntPtr h, int pid, uint ms) {
    switch (kind) { case "managed": return Managed(h); case "uia3": return Uia3(h, ms); case "uia3nocache": return Uia3NoCache(h, ms);
      case "managedtop": return ManagedTop(pid); case "uia3top": return Uia3Top(pid, ms); } throw new ArgumentException(kind);
  }
  public static string Time(string kind, IntPtr h, int pid, int runs) { return Time(() => Run(kind, h, pid, 20000), runs); }
  public static string Try(string kind, IntPtr h, int pid, uint ms) { return Try(() => Run(kind, h, pid, ms)); }
  public static string Time(Func<object> f, int runs) {
    var t = new List<double>(); string n = "";
    for (int i = 0; i < runs; i++) { var sw = Stopwatch.StartNew(); var o = f(); t.Add(sw.Elapsed.TotalMilliseconds); var l = o as List<string>; n = l != null ? l.Count.ToString() : o.ToString(); }
    t.Sort(); return "median " + t[t.Count / 2].ToString("0.0") + " ms (min " + t[0].ToString("0.0") + ", max " + t[t.Count - 1].ToString("0.0") + "), found " + n;
  }
  public static string Try(Func<object> f) {
    var sw = Stopwatch.StartNew();
    try { var o = f(); var l = o as List<string>; return "answered after " + sw.ElapsedMilliseconds + " ms: " + (l != null ? l.Count + " elements" : o.ToString()); }
    catch (Exception e) { return "threw after " + sw.ElapsedMilliseconds + " ms: " + e.GetType().Name + " 0x" + e.HResult.ToString("X8") + " " + e.Message.Split('\n')[0].Trim(); }
  }
  public static string Diff(List<string> a, List<string> b) {
    var onlyA = a.Except(b).ToList(); var onlyB = b.Except(a).ToList();
    if (onlyA.Count == 0 && onlyB.Count == 0) return "the same " + a.Count + " (type, name, id) entries";
    return "managed only (" + onlyA.Count + "): " + string.Join("; ", onlyA.Take(8)) + " / UIA3 only (" + onlyB.Count + "): " + string.Join("; ", onlyB.Take(8));
  }
}
'@
  # the windows: the WPF fixture (small), a large WPF window (600 buttons and texts), a WinForms window (Win32 controls)
  $info = Join-Path $tmp 'small.info'; $flag = Join-Path $tmp 'small.flag'
  $pr = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$Fixture`"", '-Info', "`"$info`"", '-BlockFlag', "`"$flag`"", '-BlockSec', 90, '-LifeSec', 400 -PassThru -WindowStyle Hidden
  $started += $pr; $small = Wait-Info $info
  $big = Start-Win 'big' @'
param($Info)
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
$w = New-Object Windows.Window; $w.Title = 'SPB-225 big'; $w.ShowActivated = $false; $w.ShowInTaskbar = $false; $w.Left = 40; $w.Top = 40; $w.Width = 900; $w.Height = 700
$p = New-Object Windows.Controls.WrapPanel
foreach ($i in 1..300) { $b = New-Object Windows.Controls.Button; $b.Content = "Button $i"; [Windows.Automation.AutomationProperties]::SetAutomationId($b, "b$i"); [void]$p.Children.Add($b); $t = New-Object Windows.Controls.TextBlock; $t.Text = "Text $i"; [void]$p.Children.Add($t) }
$s = New-Object Windows.Controls.ScrollViewer; $s.Content = $p; $w.Content = $s
$w.Add_ContentRendered({ "$PID $((New-Object Windows.Interop.WindowInteropHelper($w)).Handle)" | Set-Content $Info })
$st = New-Object Windows.Threading.DispatcherTimer; $st.Interval = [TimeSpan]::FromSeconds(400); $st.Add_Tick({ $w.Close() }); $st.Start()
[void]$w.ShowDialog()
'@
  $forms = Start-Win 'forms' @'
param($Info)
Add-Type -AssemblyName System.Windows.Forms
Add-Type 'using System; using System.Runtime.InteropServices; public static class SW { [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); }'
$f = New-Object Windows.Forms.Form; $f.Text = 'SPB-225 forms'; $f.ShowInTaskbar = $false; $f.Width = 500; $f.Height = 400
$f.Controls.Add((New-Object Windows.Forms.TextBox -Property @{ Name = 'tb'; Text = 'some text'; Top = 10 }))
$l = New-Object Windows.Forms.ListBox -Property @{ Name = 'lb'; Top = 40; Height = 80 }; 1..5 | ForEach-Object { [void]$l.Items.Add("Item $_") }; $f.Controls.Add($l)
$c = New-Object Windows.Forms.ComboBox -Property @{ Name = 'cb'; Top = 130 }; 1..3 | ForEach-Object { [void]$c.Items.Add("Choice $_") }; $f.Controls.Add($c)
$f.Controls.Add((New-Object Windows.Forms.CheckBox -Property @{ Name = 'ck'; Text = 'Keep me signed in'; Top = 160 }))
$f.Controls.Add((New-Object Windows.Forms.Label -Property @{ Name = 'lab'; Text = 'Please enter the username'; Top = 190; AutoSize = $true }))
$f.Controls.Add((New-Object Windows.Forms.Button -Property @{ Name = 'ok'; Text = 'Sign in'; Top = 220 }))
$f.Add_Shown({ "$PID $($f.Handle)" | Set-Content $Info })
[void][SW]::ShowWindow($f.Handle, 4)
$t = [DateTime]::Now.AddSeconds(400); while ([DateTime]::Now -lt $t -and $f.Visible) { [Windows.Forms.Application]::DoEvents(); if (-not (Test-Path $Info)) { "$PID $($f.Handle)" | Set-Content $Info }; Start-Sleep -Milliseconds 20 }
'@
  "test windows: WPF small pid $($small.Pid), WPF big pid $($big.Pid), WinForms pid $($forms.Pid)"
  # warm up each client once (first-call costs: loading, proxies), then time
  foreach ($w in $small, $big, $forms) { [void][Cmp]::Managed($w.Hwnd); [void][Cmp]::Uia3($w.Hwnd, 20000) }
  "2. speed (each $Runs runs, after one warm-up each):"
  foreach ($pair in @(@('WPF small', $small), @('WPF big', $big), @('WinForms', $forms))) {
    $n, $w = $pair
    "  $n, FindAll(Descendants) managed:              $([Cmp]::Time('managed', $w.Hwnd, $w.Pid, $Runs))"
    "  $n, FindAll(Descendants) UIA3 + cached props:  $([Cmp]::Time('uia3', $w.Hwnd, $w.Pid, $Runs))"
    "  $n, FindAll(Descendants) UIA3, a call per prop: $([Cmp]::Time('uia3nocache', $w.Hwnd, $w.Pid, $Runs))"
    "  $n, top-level windows of its process, managed: $([Cmp]::Time('managedtop', $w.Hwnd, $w.Pid, $Runs))"
    "  $n, top-level windows of its process, UIA3:    $([Cmp]::Time('uia3top', $w.Hwnd, $w.Pid, $Runs))"
  }
  # Find-Uia itself, as the scripts call it (PowerShell, the managed client, Read-Uia in a filter)
  . (Join-Path (Split-Path (Split-Path (Split-Path $Fixture))) 'skills\autonomous\scripts\uia.ps1')
  $t = foreach ($i in 1..$Runs) { $sw = [Diagnostics.Stopwatch]::StartNew(); $x = @(Find-Uia ($AE::FromHandle($big.Hwnd)) $Desc $Any 'big' { (Read-Uia $_ Name) -like 'Button*' }); $sw.Elapsed.TotalMilliseconds }
  $t = @($t | Sort-Object); "  WPF big, Find-Uia (PowerShell) with a Read-Uia Name filter: median $([math]::Round($t[[int]($t.Count / 2)], 1)) ms, $($x.Count) matched"
  "3. what each finds (managed vs UIA3, type id | name | automation id):"
  foreach ($pair in @(@('WPF small', $small), @('WPF big', $big), @('WinForms', $forms))) {
    $n, $w = $pair
    "  ${n}: $([Cmp]::Diff([Cmp]::Managed($w.Hwnd), [Cmp]::Uia3($w.Hwnd, 20000)))"
  }
  "  WinForms managed list: $(([Cmp]::Managed($forms.Hwnd)) -join '; ')"
  "  WinForms UIA3 list:    $(([Cmp]::Uia3($forms.Hwnd, 20000)) -join '; ')"
  # 4. the small WPF window's UI thread blocked (the SPB-224 case)
  Set-Content $flag x; Start-Sleep -Seconds 7
  "4. the WPF small window's UI thread blocked 7 s before (it sleeps 90 s; nothing suspended):"
  "  UIA3, limit $LimitMs ms, FindAll(Descendants) of the window: $([Cmp]::Try('uia3', $small.Hwnd, $small.Pid, [uint32]$LimitMs))"
  "  UIA3, limit $LimitMs ms, top-level windows of its process:  $([Cmp]::Try('uia3top', $small.Hwnd, $small.Pid, [uint32]$LimitMs))"
  "  managed, FindAll(Descendants) of the window:            $([Cmp]::Try('managed', $small.Hwnd, $small.Pid, [uint32]$LimitMs))"
  "  managed, top-level windows of its process:             $([Cmp]::Try('managedtop', $small.Hwnd, $small.Pid, [uint32]$LimitMs))"
  "test windows still running (never suspended): $(@($started | Where-Object { -not $_.HasExited }).Count) of $($started.Count)"
} finally {
  foreach ($pr in $started) { if (-not $pr.HasExited) { Stop-Process -Id $pr.Id -Force -ErrorAction SilentlyContinue } }   # only the windows this script started
  "closed: $(@($started | ForEach-Object { $_.Refresh(); $_.HasExited }) -join ',')"
}
