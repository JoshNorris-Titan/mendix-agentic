param([string]$Mpr, [switch]$Leave)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try {
$p = Get-MprStudioPro $Mpr
Invoke-Menu $p 'Version Control' 'Pull*'
$until = (Get-Date).AddSeconds(40); $seen = @{}
do { Start-Sleep 1
  foreach ($d in @(Get-Dialogs $p)) { $n = $d.Current.Name; if (-not $seen[$n]) { $seen[$n] = 1; $btn = ($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | % { "'$($_.Current.Name)'" }) -join ' '; $rad = ($d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::RadioButton)) | % { "'$($_.Current.Name)'" }) -join ' '; "WINDOW '$n': $(try { Get-Message $d } catch { '?' }) | buttons: $btn | radios: $rad" } }
} until ((Get-Date) -gt $until)
if (-not $Leave) { foreach ($d in @(Get-Dialogs $p)) { foreach ($b in 'Cancel','Close','OK') { $x = Find-In $d $b $CT::Button; if ($x) { Press $x; "pressed $b on '$($d.Current.Name)'"; break } } } }
} finally { Exit-UiInputLock }
