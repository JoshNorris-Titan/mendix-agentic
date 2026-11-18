param([string]$Mpr, [switch]$Close)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr
foreach ($d in @(Get-Dialogs $p)) { "'$($d.Current.Name)': $(Get-Message $d)"; "buttons: " + (($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | % { "'$($_.Current.Name)' id='$($_.Current.AutomationId)'" }) -join ' '); if ($Close) { Close-Message $d; 'closed' } }
} finally { Exit-UiInputLock }
