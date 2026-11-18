param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr
"dialogs: " + ((@(Get-Dialogs $p) | % { "'$($_.Current.Name)'" }) -join ', ')
$AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children, (Cond $AE::ProcessIdProperty $p.Id)) | % { "TOP: '$($_.Current.Name)' class=$($_.Current.ClassName)" }
$main = $AE::FromHandle($p.MainWindowHandle)
"bar buttons: " + (($main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.AutomationId -eq 'button' } | % { "'$($_.Current.Name)'" }) -join ' ')
$main.FindAll([Windows.Automation.TreeScope]::Children, (Cond $AE::ControlTypeProperty $CT::Window)) | % { "CHILD WINDOW: '$($_.Current.Name)'" }
} finally { Exit-UiInputLock }
