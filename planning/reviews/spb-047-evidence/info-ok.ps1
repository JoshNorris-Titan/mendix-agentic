param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr
$d = Get-Dialogs $p | ? { $_.Current.Name -eq 'Information' } | select -First 1
$ok = $d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.AutomationId -eq 'OK' } | select -First 1
Press $ok; 'OK pressed'; Start-Sleep 3
"dialogs: " + ((@(Get-Dialogs $p) | % { "'$($_.Current.Name)'" }) -join ', ')
} finally { Exit-UiInputLock }
