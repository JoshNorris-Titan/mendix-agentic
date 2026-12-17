param([string]$Mpr,[string]$Ui)
. $Ui
try { $p = Get-MprStudioPro $Mpr; $n=0; $last=''; $until=(Get-Date).AddSeconds(60)
do { $all=@(Get-Dialogs $p); $s=$all|?{$_.Current.Name -eq 'Sign In'}|select -First 1
  $names=($all|%{$_.Current.Name}) -join ', '; if($names -ne $last){$last=$names; "{0:HH:mm:ss.fff} windows: {1}" -f (Get-Date),$names}
  if($s){ $n++; "{0:HH:mm:ss.fff} Sign In #{1}: Cancel" -f (Get-Date),$n; Press (Find-In $s 'Cancel' $CT::Button); Start-Sleep -Milliseconds 700 }
  $m=$all|?{$_.Current.Name -in 'Commit','Error','Warning','Information'}|select -First 1
  if($m -and -not $s){ "result window $($m.Current.Name): $(Get-Message $m)"; break }
  Start-Sleep -Milliseconds 300 } until ((Get-Date) -gt $until)
"left open: "+((@(Get-Dialogs $p)|%{$_.Current.Name}) -join ', ')
} finally { Exit-UiInputLock }
