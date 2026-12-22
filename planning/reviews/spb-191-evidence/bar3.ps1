param([string]$Mpr,[string]$Out)
. "$PSScriptRoot\lib191.ps1"
try{ $p=Get-MprStudioPro $Mpr; Assert-Front $p
 $c=Wait-Dialog $p { (Read-Uia $_ Name) -eq 'Commit' } 4; $cp=Find-In $c 'CommitandPush' $CT::Button; $r=Read-Uia $cp BoundingRectangle
 $arrow=Find-Uia $c $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'arrow' { $q=Read-Uia $_ BoundingRectangle; -not (Read-Uia $_ Name) -and [Math]::Abs($q.Y-$r.Y) -lt 6 -and $q.X -ge $r.Right-3 -and $q.X -lt $r.Right+12 } -First
 Click-At $p $arrow; Start-Sleep -Milliseconds 900
 $it=@(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) 'w' | ForEach-Object { Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'i' { (Read-Uia $_ Name) -like 'Commit*' } }); $it | ForEach-Object { "ITEM '$(Read-Uia $_ Name)'" }
 Shot $p "$Out\bar-3.png"
 $o=$it | Where-Object { (Read-Uia $_ Name) -eq 'Commit locally' } | Select-Object -First 1
 if($o){ Press $o; $end=(Get-Date).AddSeconds(45); do{Start-Sleep 1;$ds=@(Get-Dialogs $p)|ForEach-Object{Read-Uia $_ Name}; if($ds -contains 'Sign In'){ Press (Find-In (Get-Dialogs $p | Where-Object {(Read-Uia $_ Name) -eq 'Sign In'}|Select-Object -First 1) 'Cancel' $CT::Button);'cancelled Sign In'}}until(-not $ds -or (Get-Date) -gt $end); "left: $($ds -join ';')" }
 Start-Sleep 2; Shot $p "$Out\bar-4.png"
}catch{"FAILED: $($_.Exception.Message)"}finally{Exit-UiInputLock}
