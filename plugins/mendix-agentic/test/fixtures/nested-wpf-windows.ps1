# SPB-242 stand-in: a WPF main window ("Stand-in Studio Pro"), a window it owns (-Outer, "Rebase"), and a "Sign In"
# box owned by THAT window, as Studio Pro 11.12.2 showed it (UI tree: Sign In's parent is Rebase,
# planning/reviews/SPB-203-evidence/11.12.2-run.txt). Studio Pro is WPF and its dialogs are owned windows, which UI
# Automation lists under their owner. Nothing is activated. The Sign In box has Studio Pro's words, a Cancel button
# (closes the box and appends "Sign In:Cancel" to -Log) and an OK button that does nothing. -NoInner: no Sign In box.
# -Elements: that many texts inside the outer window (a big dialog tree, for timing).
# Writes "<pid> <main hwnd>" and a newline to -Info once every window is shown; closes itself after -LifeSec.
param([Parameter(Mandatory)][string]$Info, [Parameter(Mandatory)][string]$Log, [string]$Outer = 'Rebase',
      [switch]$NoInner, [int]$LifeSec = 120, [int]$Elements = 0)
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase
function New-Win([string]$title, [int]$left, [int]$top) {
  $w = New-Object Windows.Window
  $w.Title = $title; $w.ShowActivated = $false; $w.ShowInTaskbar = $false
  $w.WindowStartupLocation = 'Manual'; $w.Left = $left; $w.Top = $top; $w.Width = 380; $w.Height = 180
  # its UI Automation name is its title, as Studio Pro's dialogs (WPF names a window by a lone TextBlock inside it otherwise)
  [Windows.Automation.AutomationProperties]::SetName($w, $title)
  $w
}
$main = New-Win 'Stand-in Studio Pro' 20 20
# in the taskbar: WPF gives a window kept out of it a hidden owner, and an owned window is never a process's main window
$main.ShowInTaskbar = $true
$main.Content = New-Object Windows.Controls.TextBlock -Property @{ Text = 'Stand-in main window' }
$script:outerWin = $null; $script:box = $null
$ready = { $h = (New-Object Windows.Interop.WindowInteropHelper($main)).Handle; "$PID $h" | Set-Content $Info }
$main.Add_ContentRendered({
  if ($script:outerWin) { return }
  $script:outerWin = New-Win $Outer 60 60; $script:outerWin.Owner = $main
  # -Elements: that many texts in it, for a dialog with a big tree (the review's timing check)
  $op = New-Object Windows.Controls.StackPanel
  [void]$op.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = "Stand-in $Outer window" }))
  for ($i = 0; $i -lt $Elements; $i++) { [void]$op.Children.Add((New-Object Windows.Controls.TextBlock -Property @{ Text = "row $i" })) }
  $sv = New-Object Windows.Controls.ScrollViewer; $sv.Content = $op; $script:outerWin.Content = $sv
  $script:outerWin.Add_ContentRendered({
    if ($NoInner) { & $ready; return }
    if ($script:box) { return }
    $script:box = New-Win 'Sign In' 100 100; $script:box.Owner = $script:outerWin
    $panel = New-Object Windows.Controls.StackPanel
    $t = New-Object Windows.Controls.TextBlock; $t.Text = 'Please enter the username and password for the version control server'
    [Windows.Automation.AutomationProperties]::SetAutomationId($t, 'message')
    $ok = New-Object Windows.Controls.Button; $ok.Content = 'OK'; $ok.Width = 80
    $cancel = New-Object Windows.Controls.Button; $cancel.Content = 'Cancel'; $cancel.Width = 80
    $cancel.Add_Click({ Add-Content -LiteralPath $Log 'Sign In:Cancel'; $script:box.Close() })
    [void]$panel.Children.Add($t); [void]$panel.Children.Add($ok); [void]$panel.Children.Add($cancel); $script:box.Content = $panel
    $script:box.Add_ContentRendered({ & $ready })
    $script:box.Show()
  })
  $script:outerWin.Show()
})
$stop = New-Object Windows.Threading.DispatcherTimer; $stop.Interval = [TimeSpan]::FromSeconds($LifeSec); $stop.Add_Tick({ $main.Close() }); $stop.Start()
[void]$main.ShowDialog()
