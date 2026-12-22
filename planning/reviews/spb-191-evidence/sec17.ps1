param([string]$Mpr,[string]$Out)
. "$PSScriptRoot\lib191.ps1"
try{ $p=Get-MprStudioPro $Mpr; Assert-Front $p; $main=$AE::FromHandle($p.MainWindowHandle)
 $grid=Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataGrid) 'grids' { @(Find-Uia $_ $Kids $Any 'k' { (Read-Uia $_ Name) -like '*VersionControl.Status*' }).Count -gt 0 } -First
 $sp=$null; try{$sp=$grid.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern)}catch{}; if($sp -and $sp.Current.VerticallyScrollable){$sp.SetScrollPercent(-1,0)}
 for($i=0;$i -lt 12;$i++){ Start-Sleep -Milliseconds 300
  $row=Find-Uia $grid $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'rows' { $r=$_; -not (Read-Uia $r IsOffscreen) -and @(Find-Uia $r $Desc $Any 'c' { (Read-Uia $_ Name) -eq 'Security' }).Count } -First
  if($row -or -not $sp -or $sp.Current.VerticalScrollPercent -ge 99.9){break}; $sp.ScrollVertical([Windows.Automation.ScrollAmount]::SmallIncrement);$sp.ScrollVertical([Windows.Automation.ScrollAmount]::SmallIncrement) }
 if(-not $row){throw 'no Security row'}
 try{$row.GetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView();Start-Sleep -Milliseconds 500}catch{}
 for($k=0;$k -lt 3 -and -not (Test-ClickPoint $p $row);$k++){ $sp.ScrollVertical([Windows.Automation.ScrollAmount]::SmallIncrement); Start-Sleep -Milliseconds 400 }
 Click-At $p $row; Start-Sleep -Milliseconds 400; Click-At $p $row -Right; Start-Sleep -Milliseconds 900
 $g=@(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) 'w' | ForEach-Object { Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'i' { (Read-Uia $_ Name) -like 'Go to*' } -First }) | Select-Object -First 1
 Press $g; Start-Sleep -Seconds 4; foreach($d in Get-Dialogs $p){ Dump $d 80 }; Shot $p "$Out\sec-1.png"
}catch{"FAILED: $($_.Exception.Message)"}finally{Exit-UiInputLock}
