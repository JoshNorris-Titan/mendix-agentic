param([string]$Mpr,[string]$Out)
. "$PSScriptRoot\lib191.ps1"
function Rows($d){ @(Find-Uia (Find-In $d 'ModulerolesGridControl') $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'roles') | ForEach-Object { $t=@(Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::Text) 't' | ForEach-Object { Read-Uia $_ Name }); [pscustomobject]@{El=$_;Name=$t[0];Doc="$($t[1])"} } }
try{ $p=Get-MprStudioPro $Mpr; Assert-Front $p; $main=$AE::FromHandle($p.MainWindowHandle)
 $d=Wait-Dialog $p { (Read-Uia $_ Name) -like "Security of Module*" } 5
 for($i=0;$i -lt 6;$i++){
  $dup=Rows $d | Group-Object Name | Where-Object Count -gt 1 | Select-Object -First 1; if(-not $dup){'no doubles left';break}
  $old=@($dup.Group | Where-Object { -not $_.Doc }); if($old.Count -ne 1){throw "can't tell which $($dup.Name) is old"}
  $old[0].El.GetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern).Select(); Start-Sleep -Milliseconds 300
  Press (Find-In $d 'Delete' $CT::Button); Start-Sleep -Seconds 1; "deleted old $($dup.Name)"
  foreach($q in Get-Dialogs $p){ if((Read-Uia $q Name) -notlike 'Security of Module*'){ $m=(@(Find-Uia $q $Desc (Cond $AE::ControlTypeProperty $CT::Text) 't' | ForEach-Object { Read-Uia $_ Name })|Select-Object -Unique) -join ' / '; "ASK $(Read-Uia $q Name): $m"; $y=Find-In $q 'Yes' $CT::Button; if(-not $y){$y=Find-In $q 'Delete' $CT::Button}; if($y -and $m -match 'elete'){Press $y;Start-Sleep -Milliseconds 800}else{throw 'unknown question'} } } }
 (Rows $d | ForEach-Object Name) -join ', '
 Press (Find-In $d 'OK' $CT::Button); Start-Sleep -Seconds 3; "open: " + ((Get-Dialogs $p | ForEach-Object { Read-Uia $_ Name }) -join ';'); Shot $p "$Out\sec-3.png"
}catch{"FAILED: $($_.Exception.Message)"}finally{Exit-UiInputLock}
