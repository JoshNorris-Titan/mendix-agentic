param([string]$Mpr,[string]$Out)
. "$PSScriptRoot\lib191.ps1"
try{ $p=Get-MprStudioPro $Mpr; Assert-Front $p; $main=$AE::FromHandle($p.MainWindowHandle)
 @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'b' { (Read-Uia $_ Name) -match 'update|onclude|inish' }) | ForEach-Object { "BAR '$(Read-Uia $_ Name)' en=$(Read-Uia $_ IsEnabled)" }
 $b=Find-Uia $main $Desc (Cond $AE::AutomationIdProperty 'Cancelupdate') 'cancel' -First; if(-not $b){throw 'no Cancel update'}
 Press $b 'Cancel update'; Start-Sleep -Seconds 2
 foreach($d in @(Get-Dialogs $p)){ $n=Read-Uia $d Name; $t=(@(Find-Uia $d $Desc (Cond $AE::ControlTypeProperty $CT::Text) 't' | ForEach-Object { Read-Uia $_ Name }) | Select-Object -Unique) -join ' / '; "DIALOG '$n': $t"; if($t -match 'update' -and $n -ne 'Progress'){ $y=Find-In $d 'Yes' $CT::Button; if(-not $y){$y=Find-In $d 'Continue' $CT::Button}; if($y){Press $y 'yes'; 'answered yes'} } }
 Start-Sleep -Seconds 8; "left: " + ((Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name }) -join ';'); Shot $p "$Out\s17-12.png"
}catch{"FAILED: $($_.Exception.Message)"}finally{Exit-UiInputLock}
