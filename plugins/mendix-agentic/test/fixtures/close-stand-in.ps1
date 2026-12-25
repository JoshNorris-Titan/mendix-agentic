# Test stand-in (close-save.test.mjs): a program with a main window that, asked to close, does as -Mode says. All its windows are far
# off the screen and shown without being activated. -Dir: 'ready' is written once it is up; every button pressed is a line in 'log'.
#   ask     asks "Do you want to save the changes to <document>?" for each of two documents; a Save keeps its thread busy for 3 s
#   other   asks something else             before  has the save question open already
#   frozen  its thread takes no messages    refuses answers, shows nothing, and stays
param([Parameter(Mandatory)][string]$Mode, [Parameter(Mandatory)][string]$Dir)
$ErrorActionPreference = 'Stop'; $WarningPreference = 'SilentlyContinue'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase   # WPF, as Studio Pro is: its buttons and texts are read the same way
function Log($m) { [IO.File]::AppendAllText((Join-Path $Dir 'log'), "$m`n") }
function New-Quiet([string]$title) { $w = New-Object Windows.Window; $w.Title = $title; $w.WindowStartupLocation = 'Manual'; $w.Left = -9000; $w.Top = -9000; $w.Width = 400; $w.Height = 200; $w.ShowActivated = $false; $w }
function Ask([string]$text, [string[]]$buttons) {
  $script:d = New-Quiet 'Question'; $script:d.Owner = $main; $s = New-Object Windows.Controls.StackPanel; $l = New-Object Windows.Controls.TextBlock; $l.Text = $text; $null = $s.Children.Add($l)
  foreach ($n in $buttons) { $b = New-Object Windows.Controls.Button; $b.Content = $n; $b.Add_Click({ $script:pressed = "$($this.Content)"; $script:d.Close() }); $null = $s.Children.Add($b) }
  $script:d.Content = $s; $script:pressed = ''; $null = $script:d.ShowDialog(); $script:pressed
}
function Save-Question([string]$doc) { $a = Ask "Do you want to save the changes to $doc`?" 'Save', 'Discard', 'Cancel'; Log "$doc $a"; if ($a -eq 'Save') { [Threading.Thread]::Sleep(3000); Log "$doc on disk" }; $a }
$main = New-Quiet 'Throwaway (main, Git)'
$main.Content = 'main'
$main.Add_Closing({ $e = $args[1]
  if ($Mode -eq 'ask') { foreach ($doc in 'SUB_A [M]', 'Home [M]') { if ((Save-Question $doc) -notin 'Save', 'Discard') { $e.Cancel = $true; return } } }
  elseif ($Mode -eq 'other') { Log "other $(Ask 'Close the app?' 'Save', 'Yes', 'No')"; $e.Cancel = $true }
  else { $e.Cancel = $true } })
function After([int]$ms, [scriptblock]$do) { $t = New-Object Windows.Threading.DispatcherTimer; $t.Interval = [TimeSpan]::FromMilliseconds($ms); $t.Tag = $do; $t.Add_Tick({ $this.Stop(); & $this.Tag }); $t.Start() }
$main.Add_Loaded({ After 300 {
  if ($Mode -eq 'before') { After 700 { Log 'ready'; [IO.File]::WriteAllText((Join-Path $Dir 'ready'), 'x') }; $null = Save-Question 'SUB_A [M]' }
  else { [IO.File]::WriteAllText((Join-Path $Dir 'ready'), 'x'); if ($Mode -eq 'frozen') { [Threading.Thread]::Sleep(180000) } } } })
$null = $main.ShowDialog(); Log 'ended'
