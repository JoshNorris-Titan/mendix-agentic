$roots = @(Get-ChildItem C:\Users\Josh -Directory -Force -ErrorAction SilentlyContinue | Where-Object Name -like '.claude*' | ForEach-Object FullName)
$roots += @(Get-ChildItem C:\Users\Josh\.claude-accounts -Directory -ErrorAction SilentlyContinue | ForEach-Object FullName)
$files = foreach ($r in $roots) { try { Get-ChildItem "$r\projects" -Recurse -File -Filter *.jsonl -ErrorAction Stop } catch { } }
"transcript files: $(@($files).Count)"
$hits = @{}
foreach ($f in $files) { try {
  foreach ($m in [regex]::Matches([IO.File]::ReadAllText($f.FullName), '[^"\\]{0,80}sb-run\.ps1[^"]{0,120}')) {
    $s = $m.Value -replace '\\\\','\' ; $hits[$s] = 1 + [int]$hits[$s] } } catch { "unreadable: $($f.FullName)" } }
"distinct invocation snippets: $($hits.Count)"
$hits.Keys | Where-Object { $_ -match '&&|\|\||\$\?|LASTEXITCODE|ExitCode|set -e|exit status|if \(' } | ForEach-Object { "EXIT-AWARE: $_" }
"--- sample of 25 snippets"
$hits.Keys | Select-Object -First 25 | ForEach-Object { "  $_" }
"== done"
