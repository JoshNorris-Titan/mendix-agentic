param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr
$w = Get-Dialogs $p | ? { $_.Current.Name -eq 'Warning' } | select -First 1
$y = $w.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { ($_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Text)) | % { $_.Current.Name }) -contains '_Yes' -or (Get-Message $_) -match '_?Yes' } | select -First 1
if (-not $y) { 'no Yes'; exit 1 }; Press $y; 'pressed Yes'
$d = Wait-Dialog $p { $_.Current.Name -in 'Commit','Error' } 120; "now: $($d.Current.Name)"
} finally { Exit-UiInputLock }
