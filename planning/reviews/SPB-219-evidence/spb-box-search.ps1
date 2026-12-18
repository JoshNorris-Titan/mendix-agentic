$ErrorActionPreference='SilentlyContinue'
"== $(hostname) $(Get-Date -Format o)"
"rg: " + (Get-Command rg -ErrorAction SilentlyContinue).Source
$pat = 'spb-box'
"== 1. text search for '$pat' (scripts/json/config) under C:\Users\josh52 and C:\Users\Josh; excluded: node_modules, .git, OneDrive, AppData\Local\Microsoft|Packages|Temp, session logs (*.jsonl), planning\reviews of the repo checkout"
$exts = '*.ps1','*.psm1','*.mjs','*.js','*.cjs','*.json','*.cmd','*.bat','*.sh','*.py','*.xml','*.toml','*.yml','*.yaml','*.ini','*.config'
$roots = 'C:\Users\josh52','C:\Users\Josh','C:\ProgramData\desktop-keeper','C:\ProgramData\memlog','C:\ProgramData\wu.ps1'
$skip = '\\node_modules\\|\\\.git\\|\\OneDrive|\\AppData\\Local\\(Microsoft|Packages|Temp|Mendix)\\|\\AppData\\Roaming\\Microsoft\\|\\\.m2\\|\\\.gradle\\|\\deployment\\|\\javascriptsource\\|\\theme\\|\\mxplugins\\|\\vendorlib\\|\\userlib\\'
$files = foreach ($r in $roots) { Get-ChildItem -LiteralPath $r -Recurse -File -Include $exts -Force -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch $skip -and $_.Length -lt 5MB } }
"files scanned: $(@($files).Count)"
$hits = $files | Select-String -SimpleMatch -Pattern $pat -List
$hits | ForEach-Object { $_.Path } | Sort-Object | ForEach-Object { $_ }
"== 1b. per-hit: code vs comment (lines naming spb-box, first 3 per file)"
foreach ($h in $hits) { "--- $($h.Path)"; Select-String -LiteralPath $h.Path -SimpleMatch -Pattern $pat | Select-Object -First 3 | ForEach-Object { "  $($_.LineNumber): " + $_.Line.Trim().Substring(0, [Math]::Min(180, $_.Line.Trim().Length)) } }
"== 2. scheduled tasks naming spb-box (XML of every task)"
Get-ScheduledTask | ForEach-Object { $x = Export-ScheduledTask -TaskName $_.TaskName -TaskPath $_.TaskPath; if ($x -match 'spb-box') { "HIT $($_.TaskPath)$($_.TaskName)" } }
"(end tasks)"
"== 3. environment variables naming spb-box"
[Environment]::GetEnvironmentVariables('User').GetEnumerator() + [Environment]::GetEnvironmentVariables('Machine').GetEnumerator() | Where-Object { "$($_.Value)" -match 'spb-box' } | ForEach-Object { "HIT $($_.Key)" }
"(end env)"
"== 4. running processes whose command line names spb-box"
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'spb-box' -and $_.ProcessId -ne $PID } | ForEach-Object { "HIT pid $($_.ProcessId) $($_.Name)" }
"(end processes)"
"== 5. Run / RunOnce keys naming spb-box"
'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run','HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce','HKLM:\Software\Microsoft\Windows\CurrentVersion\Run' | ForEach-Object { $k=Get-ItemProperty $_; if ($k) { $k.PSObject.Properties | Where-Object { "$($_.Value)" -match 'spb-box' } | ForEach-Object { "HIT $($_.Name)" } } }
"(end run keys)"
"== 6. startup folders"
Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup","$env:ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp" -Force | Select-Object -ExpandProperty FullName
"(end startup)"
