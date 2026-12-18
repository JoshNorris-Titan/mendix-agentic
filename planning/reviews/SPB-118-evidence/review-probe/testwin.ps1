# A harmless test window, never activated. WPF, as Studio Pro is, so its message text carries the automation id
# "message" and its button the id "OK" (the reviewer's WinForms label exposed only a number: WinForms control names
# don't reach UI Automation). Title from -Title. After the file -BlockFlag appears, its UI thread sleeps -BlockSec.
param([string]$Title = 'SPB118 Probe', [string]$Info, [string]$BlockFlag, [int]$BlockSec = 150)
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
$w = New-Object Windows.Window
$w.Title = $Title; $w.ShowActivated = $false; $w.ShowInTaskbar = $false
$w.WindowStartupLocation = 'Manual'; $w.Left = 20; $w.Top = 20; $w.Width = 360; $w.Height = 170
$panel = New-Object Windows.Controls.StackPanel
$t = New-Object Windows.Controls.TextBlock; $t.Text = 'Please enter the username and password for the version control server'
[Windows.Automation.AutomationProperties]::SetAutomationId($t, 'message')
$b = New-Object Windows.Controls.Button; $b.Content = 'OK'; $b.Width = 80
[Windows.Automation.AutomationProperties]::SetAutomationId($b, 'OK')
[void]$panel.Children.Add($t); [void]$panel.Children.Add($b); $w.Content = $panel
$timer = New-Object Windows.Threading.DispatcherTimer; $timer.Interval = [TimeSpan]::FromMilliseconds(300)
$timer.Add_Tick({ if ($BlockFlag -and (Test-Path $BlockFlag)) { Remove-Item $BlockFlag; [Threading.Thread]::Sleep($BlockSec * 1000) } })
$w.Add_ContentRendered({ $h = (New-Object Windows.Interop.WindowInteropHelper($w)).Handle; "$PID $h" | Set-Content $Info; $timer.Start() })
$stop = New-Object Windows.Threading.DispatcherTimer; $stop.Interval = [TimeSpan]::FromMinutes(10); $stop.Add_Tick({ $w.Close() }); $stop.Start()   # closes itself after 10 min
[void]$w.ShowDialog()
