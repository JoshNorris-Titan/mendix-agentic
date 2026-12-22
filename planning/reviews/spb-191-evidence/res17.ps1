param([string]$Mpr,[string[]]$Keep,[string]$Out)
. "$PSScriptRoot\lib191.ps1"
try{ $p=Get-MprStudioPro $Mpr; Assert-Front $p; $main=$AE::FromHandle($p.MainWindowHandle); $t0=Get-Date
 for($n=0;$n -lt 12 -and ((Get-Date)-$t0).TotalSeconds -lt 85;$n++){
  $grid=Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::DataGrid) 'grids' { @(Find-Uia $_ $Kids $Any 'k' { (Read-Uia $_ Name) -like '*VersionControl.Status*' }).Count -gt 0 } -First
  if(-not $grid){'no changes grid';break}
  try{$sp=$grid.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern); if($sp.Current.VerticallyScrollable){$sp.SetScrollPercent(-1,0);Start-Sleep -Milliseconds 300}}catch{}
  $row=Find-Uia $grid $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'rows' { (Read-Uia $_ Name) -like '*ConflictStatusItem' } -First
  if(-not $row){"no conflicts left after $n"; break}
  $names=@(Find-Uia $row $Desc $Any 'cells' | ForEach-Object { Read-Uia $_ Name }); $doc=$names | Where-Object { $_ -and $_ -notlike 'Item: *' -and $_ -ne 'Conflicted' } | Select-Object -First 1
  $side=if($Keep -contains $doc){'Local'}else{'New'}
  Click-At $p $row; Start-Sleep -Milliseconds 300; Click-At $p $row -Right; Start-Sleep -Milliseconds 800
  $it=@(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $p.Id) 'w' | ForEach-Object { Find-Uia $_ $Desc (Cond $AE::ControlTypeProperty $CT::MenuItem) 'i' { (Read-Uia $_ Name) -like "Resolve conflict using whole document from $side" } -First }) | Select-Object -First 1
  if(-not $it){[Windows.Forms.SendKeys]::SendWait('{ESC}'); throw "no menu item for $doc"}
  Press $it; "$doc -> $side"; Start-Sleep -Milliseconds 1500
  $w=Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -eq 'Warning' } | Select-Object -First 1
  if($w){ $m=Find-In $w 'message'; if((Read-Uia $m Name) -notlike 'This will replace Local version of this document with New version*'){ throw "unexpected warning: $(Read-Uia $m Name)" }; Press (Find-In $w 'Yes' $CT::Button) 'Yes'; Start-Sleep -Milliseconds 1500 }
  $ds=@(Get-Dialogs $p | Where-Object { (Read-Uia $_ Name) -ne 'Progress' }); if($ds.Count){ Dump $ds[0] 40; break } }
 Start-Sleep -Seconds 3; Shot $p "$Out\s17-11.png"
}catch{"FAILED: $($_.Exception.Message)"}finally{Exit-UiInputLock}
