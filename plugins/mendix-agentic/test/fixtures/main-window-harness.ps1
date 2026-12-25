# Test harness (main-window.test.mjs): this process with a titled window and, in front of it, a hint (no title, no owner), both
# far off the screen and shown without being activated. A copy of the script's property is asked with 'powershell' as the name.
param([Parameter(Mandatory)][string]$Uia)
$ErrorActionPreference = 'Stop'; $WarningPreference = 'SilentlyContinue'   # the helper window below has no public members, and Add-Type says so
. ([scriptblock]::Create([IO.File]::ReadAllText($Uia).Replace("-eq 'studiopro'", '-eq $script:named')))
Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing 'public class Quiet : System.Windows.Forms.Form { public Quiet(string t, int w) { Text = t; FormBorderStyle = System.Windows.Forms.FormBorderStyle.None; ShowInTaskbar = true; StartPosition = System.Windows.Forms.FormStartPosition.Manual; SetBounds(-9000, -9000, w, 26); } protected override bool ShowWithoutActivation { get { return true; } } }'
$script:named = 'powershell'; $me = [Diagnostics.Process]::GetCurrentProcess()
function Now { $p = Get-Process -Id $PID; [int64]$p.MainWindowHandle }
$main = New-Object Quiet 'Throwaway (main, Git)', 300; $main.Show(); [Windows.Forms.Application]::DoEvents()
$o = [ordered]@{ main = [int64]$main.Handle; alone = Now }
$hint = New-Object Quiet '', 43; $hint.TopMost = $true; $hint.Show(); [Windows.Forms.Application]::DoEvents()
$o.hint = [int64]$hint.Handle; $o.net = [int64](Get-Process -Id $PID).PSBase.MainWindowHandle; $o.withHint = Now
$me.Refresh(); $o.refreshed = [int64]$me.MainWindowHandle; $o.fromHint = [int64][UiaMainWindow]::Of($PID, $hint.Handle)
$script:named = 'studiopro'; $o.other = Now; $script:named = 'powershell'
$main.Hide(); $o.noTitled = Now
$o | ConvertTo-Json -Compress; $hint.Close(); $main.Close()
