# A harmless WPF test window (as Studio Pro is WPF), never activated, for sign-in-box.test.mjs (SPB-224). Copied from
# SPB-118's review probe (planning/reviews/SPB-118-evidence/review-probe/testwin.ps1), with the message text a parameter.
# Its message text carries the automation id "message" and its button the id "OK". It writes "<pid> <hwnd>" to -Info
# once shown; after the file -BlockFlag appears its UI thread sleeps -BlockSec (a busy window: nothing is suspended).
# It closes itself after -LifeSec.
param([string]$Title = 'Sign In', [string]$Text = 'Please enter the username and password for the version control server',
      [Parameter(Mandatory)][string]$Info, [string]$BlockFlag, [int]$BlockSec = 150, [int]$LifeSec = 600)
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
$w = New-Object Windows.Window
$w.Title = $Title; $w.ShowActivated = $false; $w.ShowInTaskbar = $false
$w.WindowStartupLocation = 'Manual'; $w.Left = 20; $w.Top = 20; $w.Width = 360; $w.Height = 170
$panel = New-Object Windows.Controls.StackPanel
$t = New-Object Windows.Controls.TextBlock; $t.Text = $Text
[Windows.Automation.AutomationProperties]::SetAutomationId($t, 'message')
$b = New-Object Windows.Controls.Button; $b.Content = 'OK'; $b.Width = 80
[Windows.Automation.AutomationProperties]::SetAutomationId($b, 'OK')
[void]$panel.Children.Add($t); [void]$panel.Children.Add($b); $w.Content = $panel
$timer = New-Object Windows.Threading.DispatcherTimer; $timer.Interval = [TimeSpan]::FromMilliseconds(300)
$timer.Add_Tick({ if ($BlockFlag -and (Test-Path $BlockFlag)) { Remove-Item $BlockFlag; [Threading.Thread]::Sleep($BlockSec * 1000) } })
$w.Add_ContentRendered({ $h = (New-Object Windows.Interop.WindowInteropHelper($w)).Handle; "$PID $h" | Set-Content $Info; $timer.Start() })
$stop = New-Object Windows.Threading.DispatcherTimer; $stop.Interval = [TimeSpan]::FromSeconds($LifeSec); $stop.Add_Tick({ $w.Close() }); $stop.Start()
[void]$w.ShowDialog()
