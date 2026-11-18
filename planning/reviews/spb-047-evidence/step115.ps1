param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr
function Btn($d, $n) { $d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.Name -eq $n -or (Get-Message $_) -match "^_?$n$" } | select -First 1 }
$main = $AE::FromHandle($p.MainWindowHandle); $bar = $main.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.Name -eq "Commit" } | select -First 1; if (-not $bar) { "no bar Commit"; exit 1 }; Press $bar; "pressed bar Commit"; $w0 = Wait-Dialog $p { $_.Current.Name -in "Warning","Commit","Error" } 240; "first: $($w0.Current.Name)"
Start-Sleep 2
$w = Get-Dialogs $p | ? { $_.Current.Name -eq 'Warning' } | select -First 1; if ($w) { "Warning: $(Get-Message $w)"; Press (Btn $w 'Yes'); 'Warning Yes' }
$d = Wait-Dialog $p { $_.Current.Name -in 'Commit','Error' } 180; "now: $($d.Current.Name)"
if ($d.Current.Name -eq 'Commit') {
  $e = @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Edit)) | ? { $_.Current.IsEnabled })[0]; "message: '$($e.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value)'"
  $cp = $d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.Name -in 'Commit and Push','Commit and combine' } | select -First 1; "main button: $($cp.Current.Name)"; $rr = $cp.Current.BoundingRectangle
  $a = @($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { -not $_.Current.Name -and [math]::Abs($_.Current.BoundingRectangle.Top - $rr.Top) -lt 4 -and $_.Current.BoundingRectangle.Left -ge $rr.Right - 2 })[0]
  Press $a; Start-Sleep 1
  $mi = $AE::RootElement.FindAll([Windows.Automation.TreeScope]::Children, (Cond $AE::ProcessIdProperty $p.Id)) | % { $_.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::MenuItem)) } | ? { $_.Current.Name -eq 'Commit locally' } | select -First 1
  if (-not $mi) { 'NO Commit locally'; exit 1 }; Press $mi; 'pressed Commit locally'
  $until = (Get-Date).AddSeconds(90); do { Start-Sleep 2 } until (-not (Get-Dialogs $p | ? { $_.Current.Name -eq 'Commit' }) -or (Get-Date) -gt $until)
}
Start-Sleep 3; "left: " + ((@(Get-Dialogs $p) | % { $_.Current.Name }) -join ', ')
} finally { Exit-UiInputLock }
