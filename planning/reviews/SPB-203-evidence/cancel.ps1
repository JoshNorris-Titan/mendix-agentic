param([int]$ProcId, [string]$Window, [string]$Button = 'Cancel')
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$AE=[Windows.Automation.AutomationElement]
$c = New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty, $ProcId)
$w = $AE::RootElement.FindFirst([Windows.Automation.TreeScope]::Children, $c)
$d = $w.FindFirst([Windows.Automation.TreeScope]::Descendants, (New-Object Windows.Automation.AndCondition((New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty,[Windows.Automation.ControlType]::Window)),(New-Object Windows.Automation.PropertyCondition($AE::NameProperty,$Window)))))
if (-not $d) { "no window '$Window'"; exit 1 }
$b = $d.FindFirst([Windows.Automation.TreeScope]::Descendants, (New-Object Windows.Automation.AndCondition((New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty,[Windows.Automation.ControlType]::Button)),(New-Object Windows.Automation.PropertyCondition($AE::NameProperty,$Button)))))
if (-not $b) { "no button '$Button' in '$Window'"; exit 1 }
$b.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); "pressed '$Button' in '$Window'"
