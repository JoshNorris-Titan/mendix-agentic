param([string]$Mpr,[string]$Out)
. "$PSScriptRoot\lib191.ps1"
$EC=[Windows.Automation.ExpandCollapsePattern]::Pattern
try{ $p=Get-MprStudioPro $Mpr; Assert-Front $p; $main=$AE::FromHandle($p.MainWindowHandle)
 $grid=Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataGrid) 'grids' { @(Find-Uia $_ $Kids $Any 'k' { (Read-Uia $_ Name) -like '*VersionControl.Status*' }).Count -gt 0 } -First
 $sp=$null; try{$sp=$grid.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern)}catch{}
 $seen=[ordered]@{}; if($sp -and $sp.Current.VerticallyScrollable){$sp.SetScrollPercent(-1,0)}
 for($i=0;$i -lt 12;$i++){ Start-Sleep -Milliseconds 300
  foreach($r in @(Find-Uia $grid $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'rows')){ $k=(@(Find-Uia $r $Desc $Any 'cells' | ForEach-Object { Read-Uia $_ Name } | Where-Object { $_ -and $_ -notlike 'Item: *' }) | Select-Object -Unique) -join ' | '; $seen[$k]=1 }
  if(-not $sp -or -not $sp.Current.VerticallyScrollable -or $sp.Current.VerticalScrollPercent -ge 99.9){break}; $sp.ScrollVertical([Windows.Automation.ScrollAmount]::LargeIncrement) }
 $seen.Keys | ForEach-Object { "ROW $_" }
 if($sp -and $sp.Current.VerticallyScrollable){$sp.SetScrollPercent(-1,0)}; Start-Sleep -Milliseconds 400
 $row=@(Find-Uia $grid $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'rows')[0]
 Click-At $p $row; Start-Sleep -Milliseconds 400; Click-At $p $row -Right; Start-Sleep -Milliseconds 1200
 @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) 'w' | ForEach-Object { Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'items' }) | ForEach-Object { "CTX $(Read-Uia $_ Name) [$(Read-Uia $_ IsEnabled)]" } | Select-Object -Unique
 Shot $p "$Out\s17-10.png"; [Windows.Forms.SendKeys]::SendWait('{ESC}')
}catch{"FAILED: $($_.Exception.Message)"}finally{Exit-UiInputLock}
