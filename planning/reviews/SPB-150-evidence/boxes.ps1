param([string]$Mpr,[string]$Ui)
. $Ui
try { $p = Get-MprStudioPro $Mpr
foreach ($d in @(Get-Dialogs $p)) { "== $($d.Current.Name)"; foreach ($e in $d.FindAll($Desc,$Any)) { $v=$null; $o=$null; if (-not $e.Current.IsPassword -and $e.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$o)) { $v=$o.Current.Value }; "  $($e.Current.ControlType.ProgrammaticName) id='$($e.Current.AutomationId)' name='$($e.Current.Name)' enabled=$($e.Current.IsEnabled) value='$v'" } }
} finally { Exit-UiInputLock }
