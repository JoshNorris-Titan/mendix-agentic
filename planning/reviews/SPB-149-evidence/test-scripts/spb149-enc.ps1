$t = "$env:TEMP\spb149"; $sc = "$t\spb149-utf8.ps1"
"OEMCP $((Get-ItemProperty HKLM:\SYSTEM\CurrentControlSet\Control\Nls\CodePage).OEMCP), ssh console cp $([Console]::OutputEncoding.CodePage)"
"[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding `$false`r`n& '$sc'`r`nexit `$LASTEXITCODE" | Set-Content "$t\inner-test.ps1" -Encoding UTF8
"& '$sc'`r`nexit `$LASTEXITCODE" | Set-Content "$t\inner-plain.ps1" -Encoding UTF8
powershell -NoProfile -ExecutionPolicy Bypass -Command "& { & '$sc' *>&1 | Out-File -Encoding utf8 '$t\old.log' }"
$env:SB_INNER="$t\inner-test.ps1"; $env:SB_LOG="$t\cur.log"
cmd.exe /d /c 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SB_INNER%" > "%SB_LOG%" 2>&1'
$env:SB_LOG="$t\chcp.log"
cmd.exe /d /c 'chcp 65001 >nul & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SB_INNER%" > "%SB_LOG%" 2>&1'
$env:SB_INNER="$t\inner-plain.ps1"; $env:SB_LOG="$t\chcp-plain.log"
cmd.exe /d /c 'chcp 65001 >nul & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%SB_INNER%" > "%SB_LOG%" 2>&1'
foreach ($f in 'old','cur','chcp','chcp-plain') { "== $f"; $b=[IO.File]::ReadAllBytes("$t\$f.log"); "first bytes: $(($b[0..2] | % { '{0:X2}' -f $_ }) -join ' ')"; [regex]::Replace([IO.File]::ReadAllText("$t\$f.log", [Text.Encoding]::UTF8), '[^\x20-\x7E\r\n]', { param($m) '<U+{0:X4}>' -f [int][char]$m.Value }) }
Remove-Item "$t\*.log", "$t\inner-*.ps1"

