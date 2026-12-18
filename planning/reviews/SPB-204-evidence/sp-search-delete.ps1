param([switch]$Delete)
"== $(hostname) $(Get-Date -Format o)"
$hits = 0
"> Task Scheduler: every task's XML searched for 'sp1112-port'"
$all = Get-ScheduledTask
foreach ($t in $all) { $x = Export-ScheduledTask -TaskName $t.TaskName -TaskPath $t.TaskPath; if ($x -match 'sp1112-port') { "HIT $($t.TaskPath)$($t.TaskName)"; $hits++ } }
"(end tasks; $($all.Count) tasks searched)"
"> C:\Users\josh52 scripts (top level and one folder down; *.ps1 *.psm1 *.mjs *.js *.cjs *.cmd *.bat *.json; AppData, node_modules, .claude skipped), the file itself and this session's *-b1.ps1 helper scripts excluded"
$files = Get-ChildItem C:\Users\josh52 -File -Depth 1 -Recurse -Force -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in '.ps1','.psm1','.mjs','.js','.cjs','.cmd','.bat','.json' -and $_.Name -ne 'sp1112-port.mjs' -and $_.Name -notlike '*-b1.ps1' -and $_.FullName -notmatch '\\(AppData|node_modules|\.claude)\\' }
"files searched: $(@($files).Count)"
$files | Select-String -SimpleMatch 'sp1112-port' -List | ForEach-Object { "HIT $($_.Path):$($_.LineNumber)"; $script:hits++ }
"(end scripts)"
"> C:\ProgramData desktop-keeper, memlog, wu.ps1"
Get-ChildItem C:\ProgramData\desktop-keeper,C:\ProgramData\memlog,C:\ProgramData\wu.ps1 -File -Recurse -ErrorAction SilentlyContinue | Select-String -SimpleMatch 'sp1112-port' -List | ForEach-Object { "HIT $($_.Path)"; $script:hits++ }
"(end ProgramData)"
"> backups (*.bak) naming it, not run by anything: " + ((Get-ChildItem C:\Users\josh52 -File -Filter *.bak | Select-String -SimpleMatch "sp1112-port" -List | ForEach-Object { $_.Path }) -join ", ")
"> installed opener names it? " + [bool](Select-String -LiteralPath C:\Users\josh52\open-1112.ps1 -SimpleMatch 'sp1112-port' -Quiet)
"> installed opener sha256 " + (Get-FileHash C:\Users\josh52\open-1112.ps1).Hash
"> last boot " + (Get-CimInstance Win32_OperatingSystem).LastBootUpTime
foreach ($n in 'Open Studio Pro (Titan Time)','Open Studio Pro (throwaway)') { $i = Get-ScheduledTaskInfo -TaskName $n; "$n | last run $($i.LastRunTime) | result $($i.LastTaskResult)" }
$f='C:\Users\josh52\sp1112-port.mjs'
"> $f : " + $(if (Test-Path $f) { "present, $((Get-Item $f).Length) bytes, sha256 $((Get-FileHash $f).Hash)" } else { 'absent' })
"hits: $hits"
if ($Delete) {
  if ($hits -gt 0) { "NOT deleted: something still refers to it" }
  elseif (Test-Path $f) {
    Remove-Item -LiteralPath $f; "deleted: $f -> now " + $(if (Test-Path $f) { 'STILL PRESENT' } else { 'absent' })
  }
}
