param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr
for ($i=0; $i -lt 6; $i++) { $ds = @(Get-Dialogs $p); if (-not $ds) { break }
  foreach ($d in $ds) { foreach ($b in 'No','Close','Cancel','OK') { $x = $d.FindAll($Desc, (Cond $AE::ControlTypeProperty $CT::Button)) | ? { $_.Current.Name -eq $b } | select -First 1; if ($x) { try { Press $x; "pressed $b on '$($d.Current.Name)'" } catch {}; break } } }
  Start-Sleep 2 }
"left: " + ((@(Get-Dialogs $p) | % { $_.Current.Name }) -join ', ')
} finally { Exit-UiInputLock }
