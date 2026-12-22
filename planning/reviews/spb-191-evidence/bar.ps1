param([string]$Mpr,[string]$Out)
. "$PSScriptRoot\lib191.ps1"
try{ $p=Get-MprStudioPro $Mpr; Assert-Front $p; $main=$AE::FromHandle($p.MainWindowHandle)
 $i=Wait-Dialog $p { (Read-Uia $_ Name) -eq 'Information' } 2; if($i){ Press (Find-In $i 'OK' $CT::Button); Start-Sleep -Seconds 1 }
 $b=Find-Uia $main $Desc (Both (Cond $AE::ControlTypeProperty $CT::Button) (Cond $AE::AutomationIdProperty 'Commit')) 'bar commit' { $r=Read-Uia $_ BoundingRectangle; $r.Y -gt 36 -and $r.Y -lt 70 } -First
 if(-not $b){throw 'no bar Commit'}; Press $b; Start-Sleep -Seconds 4
 foreach($d in Get-Dialogs $p){ Dump $d 90 }; Shot $p "$Out\bar-1.png"
}catch{"FAILED: $($_.Exception.Message)"}finally{Exit-UiInputLock}
