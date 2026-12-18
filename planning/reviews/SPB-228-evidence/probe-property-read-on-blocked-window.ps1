param($Info, $Flag, $Which, $Prop)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [Windows.Automation.AutomationElement]
$pid2, $h = (Get-Content $Info).Split(' ')
$w = $AE::FromHandle([IntPtr][long]$h)
$t = $w.FindFirst([Windows.Automation.TreeScope]::Descendants, (New-Object Windows.Automation.PropertyCondition($AE::AutomationIdProperty, 'message')))
$e = if ($Which -eq 'text') { $t } else { $w }
Set-Content $Flag x
Start-Sleep 7
$sw = [Diagnostics.Stopwatch]::StartNew()
$v = try { $e.GetCurrentPropertyValue($AE::"${Prop}Property") } catch { "ERR $($_.Exception.Message)" }
"$Which $Prop=$v ms=$($sw.ElapsedMilliseconds)"
