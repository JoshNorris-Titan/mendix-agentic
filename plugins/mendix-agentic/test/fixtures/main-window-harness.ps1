# Test harness (main-window.test.mjs): this process with a titled window, a titled one it owns in front of it (Studio Pro's
# Notification Stack) and, in front of both, a hint (no title, no owner). All far off the screen and shown without being
# activated. The script's own members are asked with 'powershell' as the name they are for.
param([Parameter(Mandatory)][string]$Scripts)
$ErrorActionPreference = 'Stop'; $WarningPreference = 'SilentlyContinue'   # the helper window below has no public members, and Add-Type says so
. ([scriptblock]::Create([IO.File]::ReadAllText((Join-Path $Scripts 'main-window.ps1')).Replace("-eq 'studiopro'", '-eq $script:named')))
Add-Type -AssemblyName System.Windows.Forms, UIAutomationClient, UIAutomationTypes
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing 'public class Quiet : System.Windows.Forms.Form { public int Asked; public Quiet(string t, int w) { Text = t; FormBorderStyle = System.Windows.Forms.FormBorderStyle.None; ShowInTaskbar = true; StartPosition = System.Windows.Forms.FormStartPosition.Manual; SetBounds(-9000, -9000, w, 26); } protected override bool ShowWithoutActivation { get { return true; } } protected override void WndProc(ref System.Windows.Forms.Message m) { if (m.Msg == 0x10) { Asked++; return; } base.WndProc(ref m); } }'
$script:named = 'powershell'; $me = [Diagnostics.Process]::GetCurrentProcess()
function Now { [int64](Get-Process -Id $PID).MainWindowHandle }
function Pump { 1..5 | ForEach-Object { [Windows.Forms.Application]::DoEvents(); Start-Sleep -Milliseconds 40 } }
$main = New-Object Quiet 'Throwaway (main, Git)', 300; $main.Show(); Pump
$o = [ordered]@{ main = [int64]$main.Handle; alone = Now }
$toast = New-Object Quiet 'Notification Stack', 200; $toast.ShowInTaskbar = $false; $toast.Owner = $main; $toast.Show(); Pump; $o.withToast = Now
$hint = New-Object Quiet '', 43; $hint.TopMost = $true; $hint.Show(); Pump
$o.hint = [int64]$hint.Handle; $o.net = [int64](Get-Process -Id $PID).PSBase.MainWindowHandle; $o.withHint = Now
$me.Refresh(); $o.refreshed = [int64]$me.MainWindowHandle; $o.fromHint = [int64][UiaMainWindow]::Of($PID, $hint.Handle)
# a second titled window without an owner, in front: .NET's answer stands when it is a good one
$second = New-Object Quiet 'Another', 100; $second.TopMost = $true; $second.Show(); Pump; $o.kept = [int64][UiaMainWindow]::Of($PID, $main.Handle); $second.Hide(); Pump
# what is listed as a dialog with the hint in front: ui.ps1's own look, by the main window it leaves out
$AE = [Windows.Automation.AutomationElement]; $all = @($AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children, (New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty, $PID))) | Where-Object { $_.Current.NativeWindowHandle -ne (Now) -and $_.Current.Name -and $_.Current.Name -ne 'Notification Stack' } | ForEach-Object { $_.Current.Name })
$o.dialogs = $all -join '|'
# closing: who is asked
$o.closed = (Get-Process -Id $PID).CloseMainWindow(); Pump; $o.asked = "main $($main.Asked), hint $($hint.Asked)"
$main.Enabled = $false; $o.held = (Get-Process -Id $PID).CloseMainWindow(); Pump; $main.Enabled = $true
$script:named = 'studiopro'; $o.other = Now; $null = (Get-Process -Id $PID).CloseMainWindow(); Pump; $o.askedOther = "main $($main.Asked), hint $($hint.Asked)"; $script:named = 'powershell'
$toast.Hide(); $main.Hide(); $o.noTitled = Now
$o | ConvertTo-Json -Compress; [Environment]::Exit(0)
