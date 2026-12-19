# SPB-242 review stand-in (WinForms): a main form, a "Rebase" form it owns, inside Rebase a child form that is NOT an
# owned window ("Changes pane": TopLevel false, a pane UI Automation still calls a Window), and a "Sign In" form owned
# by Rebase (-ChildSignIn: a child window inside Rebase instead, TopLevel false). Get-Dialogs must list Rebase and
# Sign In, never the pane. Nothing is activated or clicked.
# Writes "<pid> <main hwnd>" and a newline to -Info once every window is shown; closes itself after -LifeSec.
param([Parameter(Mandatory)][string]$Info, [int]$LifeSec = 120, [switch]$ChildSignIn)
Add-Type -AssemblyName System.Windows.Forms
$main = New-Object Windows.Forms.Form -Property @{ Text = 'Stand-in Studio Pro'; StartPosition = 'Manual'; Left = 20; Top = 20; Width = 400; Height = 200 }
$main.Add_Shown({
  # started hidden (the test's windowsHide reaches the first ShowWindow): shown again, so it is the process's main window
  $main.Visible = $false; $main.Visible = $true
  $r = New-Object Windows.Forms.Form -Property @{ Text = 'Rebase'; StartPosition = 'Manual'; Left = 60; Top = 60; Width = 400; Height = 260; ShowInTaskbar = $false }
  $pane = New-Object Windows.Forms.Form -Property @{ Text = 'Changes pane'; TopLevel = $false; FormBorderStyle = 'None'; Left = 5; Top = 5; Width = 200; Height = 100 }
  $r.Controls.Add($pane); $pane.Show()
  $r.Show($main)
  if ($ChildSignIn) {
    $s = New-Object Windows.Forms.Form -Property @{ Text = 'Sign In'; TopLevel = $false; Left = 150; Top = 60; Width = 200; Height = 120 }
    $r.Controls.Add($s); $s.Show()
  } else {
    $s = New-Object Windows.Forms.Form -Property @{ Text = 'Sign In'; StartPosition = 'Manual'; Left = 100; Top = 100; Width = 300; Height = 150; ShowInTaskbar = $false }
    $s.Show($r)
  }
  [Windows.Forms.Application]::DoEvents()
  "$PID $($main.Handle)" | Set-Content $Info
})
$t = New-Object Windows.Forms.Timer -Property @{ Interval = $LifeSec * 1000 }; $t.Add_Tick({ $main.Close() }); $t.Start()
[Windows.Forms.Application]::Run($main)
