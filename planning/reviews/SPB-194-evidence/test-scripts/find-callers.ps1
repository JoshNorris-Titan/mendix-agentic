$ErrorActionPreference = 'Continue'
"== scheduled tasks whose action mentions sb-run"
Get-ScheduledTask | ForEach-Object { $t = $_; foreach ($a in $t.Actions) { if ("$($a.Execute) $($a.Arguments)" -match 'sb-run') { "$($t.TaskPath)$($t.TaskName): $($a.Execute) $($a.Arguments)" } } }
"== shortcuts (.lnk) pointing at sb-run"
$sh = New-Object -ComObject WScript.Shell
Get-ChildItem C:\Users\Josh -Recurse -Filter *.lnk -ErrorAction SilentlyContinue -Force | ForEach-Object { try { $l = $sh.CreateShortcut($_.FullName); if ("$($l.TargetPath) $($l.Arguments)" -match 'sb-run') { "$($_.FullName): $($l.TargetPath) $($l.Arguments)" } } catch {} }
"== text files under C:\Users\Josh mentioning sb-run (skips node_modules, .git, AppData except .claude)"
$ext = '.ps1','.psm1','.cmd','.bat','.mjs','.js','.cjs','.ts','.json','.md','.txt','.py','.sh','.xml','.yml','.yaml','.html','.ini','.cfg','.toml'
$skip = '\\node_modules\\|\\\.git\\|\\AppData\\|\\\$Recycle|\.moved-2026|\\deployment\\|\\packages\\'
Get-ChildItem C:\Users\Josh -Recurse -File -Force -ErrorAction SilentlyContinue |
  Where-Object { $ext -contains $_.Extension.ToLower() -and $_.FullName -notmatch $skip -and $_.Length -lt 5MB } |
  Select-String -Pattern 'sb-run' -SimpleMatch -List -ErrorAction SilentlyContinue |
  ForEach-Object { "$($_.Path):$($_.LineNumber): $($_.Line.Trim().Substring(0, [Math]::Min(160, $_.Line.Trim().Length)))" }
"== .claude folders (settings, skills, hooks, memory; not transcripts)"
foreach ($c in Get-ChildItem C:\Users\Josh -Directory -Filter '.claude*' -Force -ErrorAction SilentlyContinue) {
  Get-ChildItem $c.FullName -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.Extension -ne '.jsonl' -and $_.FullName -notmatch '\\projects\\[^\\]+\\[0-9a-f-]{36}' -and $_.Length -lt 5MB } |
   Select-String -Pattern 'sb-run' -SimpleMatch -List -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Path):$($_.LineNumber): $($_.Line.Trim().Substring(0, [Math]::Min(160, $_.Line.Trim().Length)))" }
}
"== transcripts (.jsonl) that mention sb-run (count only)"
foreach ($c in Get-ChildItem C:\Users\Josh -Directory -Filter '.claude*' -Force -ErrorAction SilentlyContinue) {
  @(Get-ChildItem "$($c.FullName)\projects" -Recurse -File -Filter *.jsonl -ErrorAction SilentlyContinue | Select-String 'sb-run.ps1' -SimpleMatch -List -ErrorAction SilentlyContinue) | ForEach-Object { $_.Path }
}
"== done"
