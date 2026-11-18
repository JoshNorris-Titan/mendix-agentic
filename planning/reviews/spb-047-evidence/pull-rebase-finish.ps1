param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
$p = Get-MprStudioPro $Mpr
Invoke-Menu $p 'Version Control' 'Pull*'
$q = Wait-Dialog $p { $_.Current.Name -in 'Pull','Error','Warning','Information' } 120
"WINDOW: $($q.Current.Name)"
$r = Find-In $q 'Rebase' $CT::RadioButton; $r.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
Press (Find-In $q 'Pull' $CT::Button)
$done = Wait-Dialog $p { $_.Current.Name -in 'Rebase complete','Detected conflicts while rebase','Error' } 240
"WINDOW: $($done.Current.Name): $(Get-Message $done)"
"buttons: " + (($done.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | % { "'$($_.Current.Name)' id='$($_.Current.AutomationId)'" }) -join ' ')
$f = Find-In $done 'Finish' $CT::Button
if (-not $f) { $f = $done.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { (Get-Message $_) -match 'Finish' } | select -First 1 }
Press $f; 'pressed Finish'
$until = (Get-Date).AddSeconds(25); $seen=@{}
do { Start-Sleep 1; foreach ($d in @(Get-Dialogs $p)) { $n=$d.Current.Name; if (-not $seen[$n]) { $seen[$n]=1; "AFTER: '$n': $(try{Get-Message $d}catch{'?'})" } } } until ((Get-Date) -gt $until)
"left open: " + ((@(Get-Dialogs $p) | % { $_.Current.Name }) -join ', ')
} finally { Exit-UiInputLock }
