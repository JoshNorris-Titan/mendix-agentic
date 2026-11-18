param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
$p = Get-MprStudioPro $Mpr
$main = $AE::FromHandle($p.MainWindowHandle); $b = $main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.Name -eq "Commit" } | select -First 1
Press $b
$d = Wait-Dialog $p { $_.Current.Name -in "Commit","Error","Information" } 120
"DIALOG: $($d.Current.Name) "
"buttons: " + (($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | % { "'$($_.Current.Name)' id='$($_.Current.AutomationId)'" }) -join ' ')
$cp = $d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.Name -in 'Commit and Push','Commit and combine' } | select -First 1; $rr = $cp.Current.BoundingRectangle
$a = @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { -not $_.Current.Name -and -not $_.Current.AutomationId -and [math]::Abs($_.Current.BoundingRectangle.Top - $rr.Top) -lt 4 -and $_.Current.BoundingRectangle.Left -ge $rr.Right - 2 })[0]
Press $a; Start-Sleep 1
$mi = $AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children, (Cond $AE::ProcessIdProperty $p.Id)) | % { $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) } | ? { $_.Current.Name -eq 'Commit locally' } | select -First 1
if (-not $mi) { 'NO Commit locally'; exit 1 }
Press $mi; 'pressed Commit locally'
$until = (Get-Date).AddSeconds(60); do { Start-Sleep 2 } until (-not (Get-Dialogs $p | ? { $_.Current.Name -eq 'Commit' }) -or (Get-Date) -gt $until)
Start-Sleep 5
"left open: " + ((@(Get-Dialogs $p) | % { $_.Current.Name }) -join ', ')
"bar buttons now: " + (($main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.Name -in "Commit","Abort Merge" } | % { "'$($_.Current.Name)'" }) -join ' ')
} finally { Exit-UiInputLock }
