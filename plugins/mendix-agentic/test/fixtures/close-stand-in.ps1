# Test stand-in (close-save.test.mjs): a program with a main window that, asked to close, does as -Mode says. All its windows are far
# off the screen and shown without being activated. -Dir: 'ready' is written once it is up; every button pressed, and every step, is a line in 'log'.
#   ask     asks "Do you want to save the changes to <document>?" for each of two documents; a Save keeps its thread busy for 3 s
#   other   asks something else             before  has the save question open already
#   frozen  its thread takes no messages    refuses answers, shows nothing, and stays
#   again   asks about the same document again after a Save that failed
#   failowned, failownerless  after the Save, an error box with or without an owner; the close is given up
#   slow    the Save takes -Secs while it goes on answering; busy: the same with its thread busy
#   gone    after the request it has no window left, and goes on running
#   reads   has a pane whose text takes -Secs to read, its thread blocked meanwhile; then asks as 'ask' does
#   crash   ends with exit code 3 after the Save, nothing written
#   splash  shows a splash first, its main window 4 s after it is up
#   ending  saves for -Secs while it answers, then its thread takes no messages
#   report  has the Crash Report box open, which holds its main window; reportstays: a box that won't close
#   debugger  has the debugger's error box open; debuggerstays: one whose Close does nothing; errorbox: another Error box open
#   pane    refuses, and has a pane on a thread of its own whose text takes -Secs to read
param([Parameter(Mandatory)][string]$Mode, [Parameter(Mandatory)][string]$Dir, [int]$Secs = 8)
$ErrorActionPreference = 'Stop'; $WarningPreference = 'SilentlyContinue'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, UIAutomationTypes, UIAutomationProvider, System.Xaml   # WPF, as Studio Pro is: its buttons and texts are read the same way
if ($Mode -in 'reads', 'pane') { Add-Type -ReferencedAssemblies PresentationFramework, PresentationCore, WindowsBase, UIAutomationTypes, UIAutomationProvider, System.Xaml @'
using System; using System.Threading; using System.Windows; using System.Windows.Automation.Peers; using System.Windows.Controls;
public class SlowText : TextBlock {
  public int Ms; public string Log; bool done;
  class Peer : TextBlockAutomationPeer { SlowText t; public Peer(SlowText o) : base(o) { t = o; } protected override string GetNameCore() { t.Block(); return "pane"; } }
  void Block() { if (done) return; done = true; System.IO.File.AppendAllText(Log, "read\n"); Thread.Sleep(Ms); System.IO.File.AppendAllText(Log, "read done\n"); }
  protected override AutomationPeer OnCreateAutomationPeer() { return new Peer(this); }
  public static Window Pane(int ms, string log) { return new Window { Title = "Pane", WindowStartupLocation = WindowStartupLocation.Manual, Left = -9000, Top = -9000, Width = 300, Height = 150, ShowActivated = false, Content = new SlowText { Text = "pane", Ms = ms, Log = log } }; }
  public static void OnItsOwnThread(int ms, string log) { var up = new ManualResetEvent(false); var t = new Thread(() => { var w = Pane(ms, log); w.Loaded += (a, b) => up.Set(); w.Show(); System.Windows.Threading.Dispatcher.Run(); }); t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start(); up.WaitOne(); }
}
'@ }
$logFile = Join-Path $Dir 'log'
function Log($m) { [IO.File]::AppendAllText($logFile, "$m`n") }
function New-Quiet([string]$title) { $w = New-Object Windows.Window; $w.Title = $title; $w.WindowStartupLocation = 'Manual'; $w.Left = -9000; $w.Top = -9000; $w.Width = 400; $w.Height = 200; $w.ShowActivated = $false; $w }
function Ask([string]$text, [string[]]$buttons, [string]$title = 'Question', [bool]$owned = $true) {
  $script:d = New-Quiet $title; if ($owned) { $script:d.Owner = $main }; $s = New-Object Windows.Controls.StackPanel; $l = New-Object Windows.Controls.TextBlock; $l.Text = $text; $null = $s.Children.Add($l)
  foreach ($n in $buttons) { $b = New-Object Windows.Controls.Button; $b.Content = $n; $b.Add_Click({ $script:pressed = "$($this.Content)"; $script:d.Close() }); $null = $s.Children.Add($b) }
  $script:d.Content = $s; $script:pressed = ''; $null = $script:d.ShowDialog(); $script:pressed
}
function Save-Question([string]$doc) { $a = Ask "Do you want to save the changes to $doc`?" 'Save', 'Discard', 'Cancel'; Log "$doc $a"; if ($a -eq 'Save' -and $Mode -in 'ask', 'reads') { [Threading.Thread]::Sleep(3000); Log "$doc on disk" }; $a }
# waits with its messages still taken
function Pump([int]$sec) { $f = New-Object Windows.Threading.DispatcherFrame; $t = New-Object Windows.Threading.DispatcherTimer; $t.Interval = [TimeSpan]::FromSeconds($sec); $t.Tag = $f; $t.Add_Tick({ $this.Stop(); $this.Tag.Continue = $false }); $t.Start(); [Windows.Threading.Dispatcher]::PushFrame($f) }
$main = New-Quiet 'Throwaway (main, Git)'
$main.Content = 'main'; $script:closing = $false
$main.Add_Closing({ $e = $args[1]
  if ($script:closing) { Log 'asked to close again'; $e.Cancel = $true; return }
  $script:closing = $true
  try {
    if ($Mode -in 'ask', 'reads') { foreach ($doc in 'SUB_A [M]', 'Home [M]') { if ((Save-Question $doc) -notin 'Save', 'Discard') { $e.Cancel = $true; return } } }
    elseif ($Mode -eq 'other') { Log "other $(Ask "Close the app ($([char]0xE9))?" 'Save', 'Yes', 'No')"; $e.Cancel = $true }
    elseif ($Mode -in 'again', 'failowned', 'failownerless', 'slow', 'busy', 'crash', 'ending') {
      if ((Save-Question 'SUB_A [M]') -ne 'Save') { $e.Cancel = $true; return }
      if ($Mode -eq 'again') { $null = Save-Question 'SUB_A [M]'; $e.Cancel = $true }
      elseif ($Mode -like 'fail*') { Log "error '$(Ask 'The document could not be saved' 'OK' 'Error' ($Mode -eq 'failowned'))'"; $e.Cancel = $true }
      elseif ($Mode -eq 'crash') { [Environment]::Exit(3) }
      elseif ($Mode -eq 'ending') { Pump $Secs; [Threading.Thread]::Sleep(120000) }
      else { if ($Mode -eq 'slow') { Pump $Secs } else { [Threading.Thread]::Sleep($Secs * 1000) }; Log 'on disk' }
    }
    elseif ($Mode -notin 'gone', 'splash', 'report', 'debugger') { $e.Cancel = $true }
  } finally { $script:closing = $false } })
function After([int]$ms, [scriptblock]$do) { $t = New-Object Windows.Threading.DispatcherTimer; $t.Interval = [TimeSpan]::FromMilliseconds($ms); $t.Tag = $do; $t.Add_Tick({ $this.Stop(); & $this.Tag }); $t.Start() }
if ($Mode -eq 'splash') {
  $app = New-Object Windows.Application; $app.ShutdownMode = 'OnExplicitShutdown'; $sp = New-Quiet 'Studio Pro is starting'; $main.Add_Closed({ $app.Shutdown() })
  $sp.Add_Loaded({ [IO.File]::WriteAllText((Join-Path $Dir 'ready'), 'x'); After 4000 { $main.Show(); $sp.Close() } }); $sp.Show(); $null = $app.Run(); Log 'ended'; exit 0 }
$main.Add_Loaded({ After 300 {
  if ($Mode -like 'report*') { After 700 { [IO.File]::WriteAllText((Join-Path $Dir 'ready'), 'x') }
    After 300 { $script:d.Add_Closing({ Log 'box asked to close'; if ($Mode -eq 'reportstays') { $args[1].Cancel = $true } }) }; $a = Ask 'We detected that something went wrong' 'Yes', 'No', 'Send Report' 'Crash Report'; Log "box closed, pressed '$a'" }
  elseif ($Mode -like 'debugger*' -or $Mode -eq 'errorbox') { After 700 { [IO.File]::WriteAllText((Join-Path $Dir 'ready'), 'x') }
    if ($Mode -eq 'debuggerstays') { After 300 { $script:d.Add_Closing({ Log 'box asked to close'; $args[1].Cancel = $true }) } }
    $a = Ask $(if ($Mode -eq 'errorbox') { 'An error occurred while saving.' } else { "An error occurred while communicating with the debugger.`r`n`r`nError message: An error occurred while processing the response from the Debugger." }) 'Copy details', 'Details >>', 'Close' 'Error'; Log "box closed, pressed '$a'" }
  elseif ($Mode -eq 'before') { After 700 { Log 'ready'; [IO.File]::WriteAllText((Join-Path $Dir 'ready'), 'x') }; $null = Save-Question 'SUB_A [M]' }
  else {
    if ($Mode -eq 'reads') { $script:pane = [SlowText]::Pane($Secs * 1000, $logFile); $script:pane.Owner = $main; $script:pane.Show() } elseif ($Mode -eq 'pane') { [SlowText]::OnItsOwnThread($Secs * 1000, $logFile) }
    [IO.File]::WriteAllText((Join-Path $Dir 'ready'), 'x'); if ($Mode -eq 'frozen') { [Threading.Thread]::Sleep(180000) } } } })
$null = $main.ShowDialog(); Log 'ended'
if ($Mode -eq 'gone') { Start-Sleep 180 }
