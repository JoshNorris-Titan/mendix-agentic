param([int]$ProcId)
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$AE=[Windows.Automation.AutomationElement]; $TW=[Windows.Automation.TreeWalker]::ControlViewWalker
$c = New-Object Windows.Automation.PropertyCondition($AE::ProcessIdProperty, $ProcId)
foreach ($w in $AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children, $c)) {
  "TOP '$($w.Current.Name)' hwnd=$($w.Current.NativeWindowHandle) type=$($w.Current.ControlType.ProgrammaticName)"
  $wc = New-Object Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [Windows.Automation.ControlType]::Window)
  foreach ($d in $w.FindAll([Windows.Automation.TreeScope]::Descendants, $wc)) { "   window '$($d.Current.Name)' hwnd=$($d.Current.NativeWindowHandle) parent='$($TW.GetParent($d).Current.Name)'" }
}
