param([string]$Mpr)
. 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts\ui.ps1'
try { $p = Get-MprStudioPro $Mpr
foreach ($d in @(Get-Dialogs $p)) { foreach ($b in 'Cancel','Close','OK') { $x = Find-In $d $b $CT::Button; if ($x) { Press $x; "pressed $b on '$($d.Current.Name)'"; break } } }
"left: " + ((@(Get-Dialogs $p) | % { $_.Current.Name }) -join ', ')
} finally { Exit-UiInputLock }
