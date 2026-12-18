param($Info, $Flag)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [Windows.Automation.AutomationElement]
$pid2, $h = (Get-Content $Info).Split(' ')
$w = $AE::FromHandle([IntPtr][long]$h)
$t = $w.FindFirst([Windows.Automation.TreeScope]::Descendants, (New-Object Windows.Automation.PropertyCondition($AE::AutomationIdProperty, 'message')))
"before: w=$($w.GetRuntimeId() -join '.') t=$($t.GetRuntimeId() -join '.') hwnd=$h pid=$pid2"
$w2 = $AE::FromHandle([IntPtr][long]$h); $t2 = $w.FindFirst([Windows.Automation.TreeScope]::Descendants, (New-Object Windows.Automation.PropertyCondition($AE::AutomationIdProperty, 'OK')))
Set-Content $Flag x
Start-Sleep 7
$sw = [Diagnostics.Stopwatch]::StartNew()
$v = $t2.GetRuntimeId() -join '.'
"t2 rid=$v ms=$($sw.ElapsedMilliseconds)"
$sw = [Diagnostics.Stopwatch]::StartNew()
$v = $w2.GetRuntimeId() -join '.'
"w2 rid=$v ms=$($sw.ElapsedMilliseconds)"
