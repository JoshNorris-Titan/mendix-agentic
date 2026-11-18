param([string]$Mpr, [switch]$Expand)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
$p = Get-MprStudioPro $Mpr
Invoke-Menu $p 'Version Control' 'Commit*'
$d = Wait-Dialog $p { $_.Current.Name -in 'Commit','Error','Sign In','Warning' } 120
"DIALOG: $($d.Current.Name)"
function Dump($root) {
  $root.FindAll($Desc, [Windows.Automation.Condition]::TrueCondition) | ForEach-Object {
    $c = $_.Current; $pats = ($_.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName -replace 'PatternIdentifiers.Pattern','' }) -join ','
    if ($c.ControlType.ProgrammaticName -match 'Button|MenuItem|Menu|SplitButton|RadioButton' -or $c.AutomationId) {
      "{0} | name='{1}' | id='{2}' | class='{3}' | enabled={4} | pats={5} | rect={6}" -f $c.ControlType.ProgrammaticName, $c.Name, $c.AutomationId, $c.ClassName, $c.IsEnabled, $pats, $c.BoundingRectangle }
  }
}
Dump $d
if ($Expand) {
  $cands = $d.FindAll($Desc, [Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.GetSupportedPatterns() | Where-Object { $_.ProgrammaticName -like 'ExpandCollapse*' } }
  foreach ($e in $cands) { "EXPANDING: $($e.Current.ControlType.ProgrammaticName) '$($e.Current.Name)' id='$($e.Current.AutomationId)'"; try { $e.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Expand() } catch { "  expand failed: $_" } }
  Start-Sleep 2
  "--- after expand: whole desktop menus/popups of the process"
  $AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children, (Cond $AE::ProcessIdProperty $p.Id)) | ForEach-Object { "TOP: $($_.Current.ControlType.ProgrammaticName) '$($_.Current.Name)' class='$($_.Current.ClassName)'"; Dump $_ | Where-Object { $_ -match 'MenuItem' } }
}
$c = Find-In $d 'Cancel' $CT::Button; if ($c) { Press $c; 'cancelled' }
} finally { Exit-UiInputLock }
