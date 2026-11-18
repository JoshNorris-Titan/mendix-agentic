param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr; foreach ($d in @(Get-Dialogs $p | ? { $_.Current.Name -eq 'Crash Report' })) { $x = $d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.Name -eq 'No' } | select -First 1; if ($x) { Press $x } }; Start-Sleep 2; "left: " + ((@(Get-Dialogs $p) | % { $_.Current.Name }) -join ', ') } finally { Exit-UiInputLock }
