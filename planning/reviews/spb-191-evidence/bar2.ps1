param([string]$Mpr,[string]$Out)
. "$PSScriptRoot\lib191.ps1"
try{ $p=Get-MprStudioPro $Mpr; Assert-Front $p
 $end=(Get-Date).AddSeconds(40); $c=$null
 do{ $ds=@(Get-Dialogs $p); $s=$ds | Where-Object {(Read-Uia $_ Name) -eq 'Sign In'} | Select-Object -First 1; if($s){ Press (Find-In $s 'Cancel' $CT::Button); 'cancelled Sign In' }; $c=$ds | Where-Object {(Read-Uia $_ Name) -in 'Commit','Error','Warning'} | Select-Object -First 1; Start-Sleep -Milliseconds 900 }until($c -or (Get-Date) -gt $end)
 if($c -and (Read-Uia $c Name) -eq 'Commit'){ Set-CommitMessage $c 'Administration 4.3.2 to 4.5.0'; @(Find-Uia $c $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'b') | ForEach-Object { $pt=@([Windows.Automation.AutomationElement]$_).GetSupportedPatterns() | ForEach-Object ProgrammaticName; "Button '$(Read-Uia $_ Name)' id=$(Read-Uia $_ AutomationId) $($pt -join ',')" } }; Shot $p "$Out\bar-2.png"
}catch{"FAILED: $($_.Exception.Message)"}finally{Exit-UiInputLock}
