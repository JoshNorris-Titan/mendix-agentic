"utf8: caf$([char]0xe9) $([char]0x2013)"
"x" * 300
Write-Host "host line"
Write-Warning "warning line"
Write-Error "non-terminating error"
[int]'notanumber'
"continued after a statement-terminating error"
[Console]::Error.WriteLine("console stderr line")
cmd /c "exit 5"
