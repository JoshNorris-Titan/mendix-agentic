param([string]$Mpr, [string]$Message)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
$p = Get-MprStudioPro $Mpr
$open = Get-Dialogs $p | Where-Object { $_.Current.Name -eq 'Commit' } | Select-Object -First 1
if ($open) { 'a Commit window was already open'; $d = $open } else { Invoke-Menu $p 'Version Control' 'Commit*'; $d = Wait-Dialog $p { $_.Current.Name -in 'Commit','Error','Warning' } 180; if ($d.Current.Name -eq 'Warning') { "WARNING: $(Get-Message $d) (answered Yes: proof copy only)"; $y = $d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { (Get-Message $_) -match '_?Yes' } | select -First 1; Press $y; $d = Wait-Dialog $p { $_.Current.Name -in 'Commit','Error' } 180 } }
"DIALOG: $($d.Current.Name)"
$e = Find-In $d 'Message' $CT::Edit; if (-not $e) { $e = @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Edit)) | ? { $_.Current.IsEnabled })[0] }; Set-Text $e $Message
$cp = Find-In $d 'CommitandPush' $CT::Button; if (-not $cp) { $cp = Find-In $d 'Commitandcombine' $CT::Button }; if (-not $cp) { $cp = $d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.Name -in 'Commit and Push','Commit and combine' } | select -First 1 }; "main button: $($cp.Current.Name)"; $r = $cp.Current.BoundingRectangle
$a = @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | Where-Object { -not $_.Current.Name -and -not $_.Current.AutomationId -and [math]::Abs($_.Current.BoundingRectangle.Top - $r.Top) -lt 4 -and $_.Current.BoundingRectangle.Left -ge $r.Right - 2 })[0]
Press $a; Start-Sleep 1
$mi = $null; $until = (Get-Date).AddSeconds(10)
while (-not $mi -and (Get-Date) -lt $until) { $mi = $AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children, (Cond $AE::ProcessIdProperty $p.Id)) | ForEach-Object { $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) } | Where-Object { $_.Current.Name -eq 'Commit locally' } | Select-Object -First 1; if (-not $mi) { Start-Sleep -Milliseconds 300 } }
if (-not $mi) { 'NO Commit locally item'; exit 1 }
Press $mi
$until = (Get-Date).AddMinutes(3)
do { Start-Sleep 2; $all = @(Get-Dialogs $p); $err = $all | Where-Object { $_.Current.Name -in 'Error','Warning','Information' } | Select-Object -First 1; if ($err) { "BOX $($err.Current.Name): $(Get-Message $err)" ; break } } until (-not ($all | Where-Object { $_.Current.Name -eq 'Commit' }) -or (Get-Date) -gt $until)
"commit window open now: $([bool](Get-Dialogs $p | Where-Object { $_.Current.Name -eq 'Commit' }))"
} finally { Exit-UiInputLock }
