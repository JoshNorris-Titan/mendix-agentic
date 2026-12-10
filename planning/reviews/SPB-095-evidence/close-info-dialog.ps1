# SPB-095: read and dismiss Studio Pro's "Information" dialog through ui.ps1's helpers (Get-Dialogs, Get-Message,
# Find-In, now all through Find-Uia) on the 11.17 proof copy
param([Parameter(Mandatory)][string]$Mpr, [Parameter(Mandatory)][string]$Lib)
$ErrorActionPreference = 'Stop'
. $Lib
try {
  $p = Get-MprStudioPro $Mpr
  "studio pro: $($p.Id) $($p.Path)"
  $d = Wait-Dialog $p { $_.Current.Name -eq 'Information' } 10
  if (-not $d) { 'no Information dialog'; return }
  "dialog: '$($d.Current.Name)'; message: $(Get-Message $d)"
  Press (Find-In $d 'OK' $CT::Button)
  Start-Sleep -Seconds 1
  "after OK, dialogs left: $((@(Get-Dialogs $p) | ForEach-Object { $_.Current.Name }) -join ', ')"
} finally { Exit-UiInputLock }
