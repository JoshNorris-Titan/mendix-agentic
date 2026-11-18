param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
$p = Get-MprStudioPro $Mpr
Invoke-Menu $p 'Version Control' 'Pull*'
$q = Wait-Dialog $p { $_.Current.Name -in 'Pull','Error','Warning','Information' } 120
"WINDOW: $($q.Current.Name)"
$r = Find-In $q 'Merge' $CT::RadioButton; $r.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select()
Press (Find-In $q 'Pull' $CT::Button)
$main = $AE::FromHandle($p.MainWindowHandle); $b = $null; $until = (Get-Date).AddSeconds(240)
while (-not $b -and (Get-Date) -lt $until) { Start-Sleep 1; $b = $main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.Name -eq 'Commit' -and $_.Current.AutomationId -eq 'button' } | select -First 1 }
if (-not $b) { 'NO merge bar Commit'; "dialogs: " + ((@(Get-Dialogs $p) | % { $_.Current.Name }) -join ', '); exit 1 }
"bar buttons: " + (($main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.AutomationId -eq 'button' } | % { "'$($_.Current.Name)'" }) -join ' ')
Press $b
$d = Wait-Dialog $p { $_.Current.Name -in 'Commit','Error' } 120
"DIALOG: $($d.Current.Name) message='$((Find-In $d 'Message' $CT::Edit).GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value)'"
"buttons: " + (($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | % { "'$($_.Current.Name)' id='$($_.Current.AutomationId)'" }) -join ' ')
$cp = Find-In $d 'CommitandPush' $CT::Button; if (-not $cp) { $cp = Find-In $d 'Commitandcombine' $CT::Button }; $rr = $cp.Current.BoundingRectangle
$a = @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { -not $_.Current.Name -and -not $_.Current.AutomationId -and [math]::Abs($_.Current.BoundingRectangle.Top - $rr.Top) -lt 4 -and $_.Current.BoundingRectangle.Left -ge $rr.Right - 2 })[0]
Press $a; Start-Sleep 1
$mi = $AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children, (Cond $AE::ProcessIdProperty $p.Id)) | % { $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) } | ? { $_.Current.Name -eq 'Commit locally' } | select -First 1
if (-not $mi) { 'NO Commit locally'; exit 1 }
Press $mi; 'pressed Commit locally'
$until = (Get-Date).AddSeconds(60); do { Start-Sleep 2 } until (-not (Get-Dialogs $p | ? { $_.Current.Name -eq 'Commit' }) -or (Get-Date) -gt $until)
Start-Sleep 5
"left open: " + ((@(Get-Dialogs $p) | % { $_.Current.Name }) -join ', ')
"bar buttons now: " + (($main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.AutomationId -eq 'button' } | % { "'$($_.Current.Name)'" }) -join ' ')
} finally { Exit-UiInputLock }
