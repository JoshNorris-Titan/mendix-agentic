param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr
$d = Get-Dialogs $p | ? { $_.Current.Name -eq 'Commit' } | select -First 1
$d.FindAll($Desc, [Windows.Automation.Condition]::TrueCondition) | % { $c = $_.Current
  if ($c.ControlType.ProgrammaticName -match 'Button|MenuItem|RadioButton|Edit|ComboBox|Hyperlink|SplitButton') { "{0} | name='{1}' | id='{2}' | class='{3}' | enabled={4} | rect={5} | pats={6}" -f $c.ControlType.ProgrammaticName, $c.Name, $c.AutomationId, $c.ClassName, $c.IsEnabled, $c.BoundingRectangle, (($_.GetSupportedPatterns() | % { $_.ProgrammaticName -replace 'PatternIdentifiers.Pattern','' }) -join ',') } }
} finally { Exit-UiInputLock }
