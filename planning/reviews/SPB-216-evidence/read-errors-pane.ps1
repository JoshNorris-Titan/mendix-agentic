# SPB-216: in the Studio Pro this session opened (pid given), close the "Information: cannot be deployed" message with OK,
# select the Errors tab and read every row in it. Touches only that process's window.
param([Parameter(Mandatory)][int]$ProcessId, [switch]$NoOk)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$A = [System.Windows.Automation.AutomationElement]; $S = [System.Windows.Automation.TreeScope]
$P = { param($prop, $val) New-Object System.Windows.Automation.PropertyCondition($prop, $val) }
$w = $A::FromHandle((Get-Process -Id $ProcessId).MainWindowHandle)
if (-not $NoOk) {
  $info = $w.FindFirst($S::Descendants, (New-Object System.Windows.Automation.AndCondition((& $P $A::ControlTypeProperty ([System.Windows.Automation.ControlType]::Window)), (& $P $A::NameProperty 'Information'))))
  if ($info) {
    $msg = $info.FindAll($S::Descendants, (& $P $A::ControlTypeProperty ([System.Windows.Automation.ControlType]::Text))) | ForEach-Object { $_.Current.Name }
    "Information dialog: $($msg -join ' | ')"
    $ok = $info.FindFirst($S::Descendants, (New-Object System.Windows.Automation.AndCondition((& $P $A::ControlTypeProperty ([System.Windows.Automation.ControlType]::Button)), (& $P $A::NameProperty 'OK'))))
    $ok.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); 'pressed OK'; Start-Sleep -Seconds 2
  } else { 'no Information dialog' }
}
$tab = $w.FindFirst($S::Descendants, (New-Object System.Windows.Automation.AndCondition((& $P $A::ControlTypeProperty ([System.Windows.Automation.ControlType]::TabItem)), (& $P $A::NameProperty 'Errors'))))
$tab.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select(); 'selected Errors tab'; Start-Sleep -Seconds 3
# the tab's own content: everything under the tab's parent pane that appeared after selecting it
$pane = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($tab)
$items = $pane.FindAll($S::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
"errors tab area: $($items.Count) elements"
foreach ($e in $items) {
  $n = try { $e.Current.Name } catch { '' }; $ct = $e.Current.ControlType.ProgrammaticName -replace 'ControlType\.', ''
  if ($ct -in @('DataItem', 'Text', 'Button', 'Custom', 'TabItem', 'Header', 'HeaderItem', 'ListItem', 'TreeItem') -and $n) { "  [$ct] $($n -replace '\s+', ' ')" }
}
