param($Mpr, $Scripts, [switch]$Look)
. (Join-Path $Scripts 'uia.ps1')
$ErrorActionPreference='Stop'
$procId=(Get-Content -LiteralPath "$Mpr.lock" -Raw|ConvertFrom-Json).ProcessId
$main=$AE::FromHandle((Get-Process -Id $procId).MainWindowHandle)
$docs=@(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::Document) 'd'); 'pages: '+(($docs|%{ if((Read-Uia $_ ([Windows.Automation.ValuePattern]::ValueProperty)) -match '/component/([^/]+)/'){$Matches[1]}}) -join ', ')
$pg=$docs|?{(Read-Uia $_ ([Windows.Automation.ValuePattern]::ValueProperty)) -like '*/component/app-explorer/*'}|select -First 1
$items={@(Find-Uia $pg $Desc (Cond $AE::ControlTypeProperty $CT::TreeItem) 'i')}
$g=Find-Uia $pg $Desc (Cond $AE::ControlTypeProperty $CT::DataGrid) 'g' -First
'rows as found: '+((& $items|%{Read-Uia $_ Name}) -join ', ')
$scroll={param($to) try{ $g.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern).SetScrollPercent(-1,$to); "scrolled to $to%" }catch{ "no scroll to $($to)%: $($_.Exception.Message)" }; Start-Sleep 2}
& $scroll 0
$m=& $items|?{(Read-Uia $_ Name) -eq 'MyFirstModule'}|select -First 1
if($m){ $ec=$m.GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern); "MyFirstModule was $($ec.Current.ExpandCollapseState)"; if("$($ec.Current.ExpandCollapseState)" -ne 'Expanded'){$ec.Expand(); Start-Sleep 2} } else { 'MyFirstModule is below the first screen' }
& $scroll 60
'App Explorer rows in the tree: '+((& $items|%{Read-Uia $_ Name}) -join ', ')
$f=$docs|?{(Read-Uia $_ ([Windows.Automation.ValuePattern]::ValueProperty)) -like '*/component/find-results/*'}|select -First 1
if($f){'Find Results cells: '+((@(Find-Uia $f $Desc (Cond $AE::ControlTypeProperty $CT::DataItem) 'c')|%{Read-Uia $_ Name}|?{$_ -notmatch 'pixels'}) -join ', ')}
