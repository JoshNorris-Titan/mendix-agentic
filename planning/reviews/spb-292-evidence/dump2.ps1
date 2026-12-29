param($Mpr, $Scripts, $Search)
. (Join-Path $Scripts 'uia.ps1')
$ErrorActionPreference='Stop'
$procId=(Get-Content -LiteralPath "$Mpr.lock" -Raw|ConvertFrom-Json).ProcessId
$main=$AE::FromHandle((Get-Process -Id $procId).MainWindowHandle)
$items={ @(Find-Uia $main $Desc (Cond $AE::ControlTypeProperty $CT::TreeItem) 'tree items') }
$r={param($e) $b=Read-Uia $e BoundingRectangle; "[$([int]$b.X),$([int]$b.Y) $([int]$b.Width)x$([int]$b.Height)]"}
function Show($e){ "$((Read-Uia $e ControlType).ProgrammaticName -replace 'ControlType.','') id='$(Read-Uia $e AutomationId)' NAME='$(Read-Uia $e Name)' help='$(Read-Uia $e HelpText)' cls='$(Read-Uia $e ClassName)' status='$(Read-Uia $e ItemStatus)' off=$(Read-Uia $e IsOffscreen) en=$(Read-Uia $e IsEnabled) $(& $r $e) ec='$(Read-Uia $e ([Windows.Automation.ExpandCollapsePattern]::ExpandCollapseStateProperty))' sel='$(Read-Uia $e ([Windows.Automation.SelectionItemPattern]::IsSelectedProperty))' pats=$(($e.GetSupportedPatterns()|%{$_.ProgrammaticName -replace 'PatternIdentifiers.Pattern',''}) -join ',')" }
function Dump($t){ "=== $t"; foreach($i in & $items){ "- $(Show $i)"; foreach($k in @(Find-Uia $i $Desc $Any 'kids')){ "    $(Show $k)" } } }
Dump 'as opened'
$grid=@(& $items)[0]; $grid=[Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($grid)
"GRID $(Show $grid)"; $u=$grid; for($n=0;$n -lt 4 -and $u;$n++){ $u=[Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($u); "UP $(Show $u)" }
$ed=@(Find-Uia $u $Desc (Cond $AE::ControlTypeProperty $CT::Edit) 'edits'); "EDITS $($ed.Count)"; $ed|%{Show $_}
$doc=[Windows.Automation.TreeWalker]::ControlViewWalker.GetParent([Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($grid))
"BAR"; @(Find-Uia $doc $Desc $Any 'doc')|?{(Read-Uia $_ ControlType) -in $CT::ToolBar,$CT::Button,$CT::Edit,$CT::Text -and (Read-Uia $_ Name) -notlike 'Expand *'}|%{Show $_}
$vp=$ed[0].GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
foreach($t in ($Search -split ',')){ $vp.SetValue($t); Start-Sleep 3; "value now '$($vp.Current.Value)'"; Dump "search '$t'" }
$vp.SetValue(''); Start-Sleep 3; Dump 'emptied'
# open every closed row by its button
for($k=0;$k -lt 3;$k++){ foreach($b in @(Find-Uia $grid $Desc (Cond $AE::ControlTypeProperty $CT::Button) 'buttons' {(Read-Uia $_ Name) -like 'Expand *' -and -not (Read-Uia $_ IsOffscreen)})){ try{$b.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke(); "pressed"}catch{"press failed $($_.Exception.Message)"}; Start-Sleep -Milliseconds 600 } }
Start-Sleep 2; Dump 'opened by buttons'
$sp=$doc.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern); "DOC scroll v=$($sp.Current.VerticallyScrollable) $($sp.Current.VerticalScrollPercent) view $($sp.Current.VerticalViewSize)"
foreach($e in @(Find-Uia $doc $Desc $Any 'x')){ $s=$null; if(Read-Uia $e IsScrollPatternAvailable){ $s=$e.GetCurrentPattern([Windows.Automation.ScrollPattern]::Pattern); "SCROLLER v=$($s.Current.VerticallyScrollable) $($s.Current.VerticalScrollPercent) $(Show $e)" } }
