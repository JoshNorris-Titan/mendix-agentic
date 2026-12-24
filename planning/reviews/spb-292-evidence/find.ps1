param($Mpr, $Scripts)
. (Join-Path $Scripts 'uia.ps1')
$ErrorActionPreference='Stop'
$procId=(Get-Content -LiteralPath "$Mpr.lock" -Raw|ConvertFrom-Json).ProcessId
$main=$AE::FromHandle((Get-Process -Id $procId).MainWindowHandle)
$show={param($e) "$((Read-Uia $e ControlType).ProgrammaticName -replace 'ControlType.','') id='$(Read-Uia $e AutomationId)' NAME='$(Read-Uia $e Name)' cls='$(Read-Uia $e ClassName)' off=$(Read-Uia $e IsOffscreen) val='$(Read-Uia $e ([Windows.Automation.ValuePattern]::ValueProperty))'"}
'WINDOWS'; @(Find-Uia $AE::RootElement $Kids (Cond $AE::ProcessIdProperty $procId) 'w')|%{& $show $_}
'TABS'; @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::TabItem) 't')|%{& $show $_}
'DOCUMENTS'; foreach($d in @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::Document) 'd')){ "DOC $(& $show $d)"; $u=$d; for($i=0;$i -lt 9 -and $u;$i++){ $u=Get-UiaParent $u; "   up $(& $show $u)" }; @(Find-Uia $d $Desc $Any 'x')|select -First 90|%{"      $(& $show $_)"} }
'HITS'; foreach($h in @(Find-Uia $main $Desc $Any 'all' {(Read-Uia $_ Name) -like '*ACT_Order_Caller*' -or (Read-Uia $_ Name) -like '*FindResult*'})){ "HIT $(& $show $h)"; $u=$h; for($i=0;$i -lt 6 -and $u;$i++){ $u=Get-UiaParent $u; "   up $(& $show $u)" } }
