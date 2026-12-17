# Starts a helper that shares this script's output and keeps writing to it for 10 s after the script exits.
$g = Start-Process powershell.exe -ArgumentList '-NoProfile -Command "1..40 | ForEach-Object { ''helper line '' + $_; Start-Sleep -Milliseconds 250 }"' -NoNewWindow -PassThru
Set-Content "$env:TEMP\spb149\grandchild.pid" $g.Id
"started writing helper pid $($g.Id), exiting 0"
exit 0
