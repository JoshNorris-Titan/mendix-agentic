param([string]$Mpr,[string]$Out)
. "$PSScriptRoot\lib191.ps1"
try{ $p=Get-MprStudioPro $Mpr; Assert-Front $p; $main=$AE::FromHandle($p.MainWindowHandle)
 $g=Find-Uia $main $Desc (Both (Cond $AE::ControlTypeProperty $CT::Button) (Cond $AE::NameProperty 'Go to')) 'go' -First
 "go to enabled: $(Read-Uia $g IsEnabled)"; Press $g; Start-Sleep -Seconds 3
 foreach($d in Get-Dialogs $p){ Dump $d 120 }
 @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::TabItem) 'tabs' ) | ForEach-Object { "TAB $(Read-Uia $_ Name)" }
 Shot $p "$Out\sec-2.png"
}catch{"FAILED: $($_.Exception.Message)"}finally{Exit-UiInputLock}
