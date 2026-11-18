param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
$p = Get-MprStudioPro $Mpr
Invoke-Menu $p 'Version Control' 'Commit*'
$d = Wait-Dialog $p { $_.Current.Name -in 'Commit','Error' } 120
"DIALOG: $($d.Current.Name)"
$cp = Find-In $d 'CommitandPush' $CT::Button
$r = $cp.Current.BoundingRectangle
$btns = $d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | Where-Object { -not $_.Current.Name -and -not $_.Current.AutomationId -and [math]::Abs($_.Current.BoundingRectangle.Top - $r.Top) -lt 4 -and $_.Current.BoundingRectangle.Left -ge $r.Right - 2 }
"arrow candidates: $(@($btns).Count)"
$a = @($btns)[0]
"arrow children: " + (($a.FindAll($Desc, [Windows.Automation.Condition]::TrueCondition) | ForEach-Object { "$($_.Current.ControlType.ProgrammaticName):'$($_.Current.Name)'" }) -join ', ')
Press $a
Start-Sleep 2
$AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children, (Cond $AE::ProcessIdProperty $p.Id)) | ForEach-Object {
  "TOP: $($_.Current.ControlType.ProgrammaticName) '$($_.Current.Name)' class='$($_.Current.ClassName)'"
  $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) | ForEach-Object { "   MenuItem '$($_.Current.Name)' id='$($_.Current.AutomationId)' enabled=$($_.Current.IsEnabled) pats=$((($_.GetSupportedPatterns()|%{$_.ProgrammaticName}) -join ','))" }
}
"--- inside dialog menu items:"
$d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) | ForEach-Object { "   MenuItem '$($_.Current.Name)'" }
[System.Windows.Forms.SendKeys]::SendWait('{ESC}') 2>$null
Start-Sleep 1
$c = Find-In $d 'Cancel' $CT::Button; if ($c) { Press $c; 'cancelled' }
} finally { Exit-UiInputLock }
