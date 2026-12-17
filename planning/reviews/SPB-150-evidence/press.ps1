param([string]$Mpr,[string]$Ui,[string]$Win,[string]$Btn)
. $Ui
try { $p = Get-MprStudioPro $Mpr; $d = Get-Dialogs $p | ? { $_.Current.Name -eq $Win } | select -First 1; "$Win says: $(Get-Message $d)"; Press (Find-Button $d $Btn); Start-Sleep 3; "left open: " + ((@(Get-Dialogs $p) | % { $_.Current.Name }) -join ', ') } finally { Exit-UiInputLock }
