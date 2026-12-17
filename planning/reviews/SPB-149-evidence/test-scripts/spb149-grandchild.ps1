# Starts a helper that inherits this script's output (as launch-core's port guard does) and outlives it by 40 s.
$g = Start-Process powershell.exe -ArgumentList '-NoProfile -Command "Start-Sleep 40; ''helper line after 40 s''"' -NoNewWindow -PassThru
Set-Content "$env:TEMP\spb149\grandchild.pid" $g.Id
"started helper pid $($g.Id), exiting 0"
exit 0
