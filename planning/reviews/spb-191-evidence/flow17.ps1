# whole update up to the conflicts: overview > module > Update > From file > packages > questions
param([string]$Mpr,[string]$Module,[string]$Old,[string]$New,[string]$Out,[switch]$Resume)
. "$PSScriptRoot\lib191.ps1"
$EC=[Windows.Automation.ExpandCollapsePattern]::Pattern
function Texts($d){ (@(Find-Uia $d $Desc (Cond $AE::ControlTypeProperty $CT::Text) 't' | ForEach-Object { Read-Uia $_ Name } | Where-Object {$_}) | Select-Object -Unique) -join ' / ' }
try{ $began=Get-Date; $p=Get-MprStudioPro $Mpr; Assert-Front $p; $main=$AE::FromHandle($p.MainWindowHandle)
 if(-not $Resume){
 $m=Find-TopMenu $main 'App'; $m.GetCurrentPattern($EC).Expand(); Start-Sleep -Milliseconds 700
 $t=Find-Uia $m $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'Tools' { (Read-Uia $_ Name) -eq 'Tools' } -First; $t.GetCurrentPattern($EC).Expand(); Start-Sleep -Milliseconds 700
 Press (Find-Uia $t $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'MO' { (Read-Uia $_ Name) -eq 'Module Overview' } -First)
 $u=(Get-Date).AddSeconds(15); do{ Start-Sleep -Milliseconds 700; $cell=Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'rows' { (Read-Uia $_ AutomationId) -like "*-$Module-name" } -First }until($cell -or (Get-Date) -gt $u)
 Click-At $p $cell; Start-Sleep -Milliseconds 600
 Click-At $p (Find-Uia $main $Desc (Both (Cond $AE::ControlTypeProperty $CT::Button) (Cond $AE::NameProperty 'Update')) 'Update' -First); Start-Sleep -Seconds 1
 $f=Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'i' { (Read-Uia $_ Name) -like 'From file*' } -First; Click-At $p $f
 $d=Wait-Dialog $p { (Read-Uia $_ Name) -like 'Update from file*' } 10; if(-not $d){throw 'no dialog'}
 $e=@(Find-Uia $d $Desc (Cond $AE::ControlTypeProperty $CT::Edit) 'boxes')
 Set-Text ($e | Where-Object { (Read-Uia $_ AutomationId) -like 'Originalversion*' }) $Old; Set-Text ($e | Where-Object { (Read-Uia $_ AutomationId) -eq 'Newversion' }) $New
 Press (Find-In $d 'OK' $CT::Button); "submitted at $([int]((Get-Date)-$began).TotalSeconds)s"
 }
 $quiet=0; $end=(Get-Date).AddSeconds(60)
 while((Get-Date) -lt $end -and $quiet -lt 3){ Start-Sleep -Milliseconds 1200; $ds=@(Get-Dialogs $p); if(-not $ds.Count){$quiet++;continue}; $quiet=0
  foreach($x in $ds){ $n=Read-Uia $x Name; if($n -like 'Module Update*' -or $n -like 'Update from file*'){continue}; $tx=Texts $x; "ASK $n`: $($tx.Substring(0,[Math]::Min(330,$tx.Length)))"
   if($tx -match 'package ID of the original'){ Press (Find-In $x 'Continue' $CT::Button) } elseif($n -eq 'Match results'){ Press (Find-In $x 'OK' $CT::Button) } else { throw 'unknown question; left open' } } }
 "done at $([int]((Get-Date)-$began).TotalSeconds)s"
 @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::Text) 'bar' { (Read-Uia $_ Name) -match '^(Updating module|Update complete)' }) | ForEach-Object { Read-Uia $_ Name } | Select-Object -Unique
 Click-At $p (Find-Uia $main $Desc (Both (Cond $AE::ControlTypeProperty $CT::TabItem) (Cond $AE::NameProperty 'Changes')) 'tab' -First)
 Shot $p "$Out\sc-1.png"
}catch{"FAILED: $($_.Exception.Message)"}finally{Exit-UiInputLock}
