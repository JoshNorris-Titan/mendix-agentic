# SPB-194 caller search, revision 2: walks C:\Users\Josh one folder at a time; a folder that can't be read is
# counted and skipped, never fatal. Junctions and symlinks are not followed.
$ErrorActionPreference = 'Continue'
$root = 'C:\Users\Josh'
$skipNames = 'node_modules', '.git', '$Recycle.Bin'
$textExt = '.ps1','.psm1','.cmd','.bat','.mjs','.js','.cjs','.ts','.json','.md','.txt','.py','.sh','.xml','.yml','.yaml','.html','.ini','.cfg','.toml'
$dirs = 0; $unreadable = New-Object Collections.Generic.List[string]
$text = New-Object Collections.Generic.List[IO.FileInfo]; $lnk = New-Object Collections.Generic.List[IO.FileInfo]; $jsonl = New-Object Collections.Generic.List[IO.FileInfo]
$stack = New-Object Collections.Generic.Stack[IO.DirectoryInfo]; $stack.Push((New-Object IO.DirectoryInfo $root))
while ($stack.Count) {
  $d = $stack.Pop(); $dirs++
  try { $entries = $d.GetFileSystemInfos() } catch { $unreadable.Add("$($d.FullName): $($_.Exception.InnerException.Message)$($_.Exception.Message)"); continue }
  foreach ($e in $entries) {
    if ($e -is [IO.DirectoryInfo]) {
      if ($e.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
      if ($skipNames -contains $e.Name) { continue }
      # AppData is skipped except for the Claude transcripts' own folders (none live there, but say so)
      if ($e.FullName -eq "$root\AppData") { continue }
      $stack.Push($e)
    } else {
      $x = $e.Extension.ToLower()
      if ($x -eq '.lnk') { $lnk.Add($e) } elseif ($x -eq '.jsonl') { $jsonl.Add($e) } elseif ($textExt -contains $x -and $e.Length -lt 5MB) { $text.Add($e) }
    }
  }
}
"== walk of $root (skips node_modules, .git, AppData, junctions): $dirs folders, $($unreadable.Count) unreadable (skipped)"
$unreadable | ForEach-Object { "   unreadable: $_" }

"== 1. scheduled tasks whose action mentions sb-run"
$tasks = @(Get-ScheduledTask -ErrorAction SilentlyContinue); $taskHits = 0
foreach ($t in $tasks) { foreach ($a in $t.Actions) { if ("$($a.Execute) $($a.Arguments) $($a.WorkingDirectory)" -match 'sb-run') { $taskHits++; "   $($t.TaskPath)$($t.TaskName): $($a.Execute) $($a.Arguments)" } } }
"   tasks checked: $($tasks.Count), matching: $taskHits"

"== 2. shortcuts (.lnk) pointing at sb-run"
$sh = New-Object -ComObject WScript.Shell; $lnkHits = 0
foreach ($f in $lnk) { try { $l = $sh.CreateShortcut($f.FullName); if ("$($l.TargetPath) $($l.Arguments)" -match 'sb-run') { $lnkHits++; "   $($f.FullName): $($l.TargetPath) $($l.Arguments)" } } catch { "   unreadable shortcut: $($f.FullName)" } }
"   shortcuts checked: $($lnk.Count), matching: $lnkHits"

"== 3. text files mentioning sb-run (scripts, json, md ...; .claude folders included)"
$textHits = 0; $textErr = 0
foreach ($f in $text) {
  try { $m = Select-String -LiteralPath $f.FullName -Pattern 'sb-run' -SimpleMatch -List -ErrorAction Stop } catch { $textErr++; continue }
  if ($m) { $textHits++; "   $($m.Path):$($m.LineNumber): $($m.Line.Trim().Substring(0, [Math]::Min(150, $m.Line.Trim().Length)))" }
}
"   text files checked: $($text.Count), matching: $textHits, unreadable: $textErr"

"== 4. Claude transcripts (.jsonl) that run sb-run.ps1 (the command text, not quoted file content)"
$jHits = 0; $jErr = 0; $snips = @{}
foreach ($f in $jsonl) {
  try { $s = [IO.File]::ReadAllText($f.FullName) } catch { $jErr++; continue }
  if ($s.IndexOf('sb-run.ps1') -lt 0) { continue }
  $jHits++
  foreach ($m in [regex]::Matches($s, '"command":"[^"]{0,200}sb-run\.ps1[^"]{0,200}')) { $snips[$m.Value.Substring(11)] = 1 }
  "   $($f.FullName)"
}
"   transcripts checked: $($jsonl.Count), mentioning sb-run.ps1: $jHits, unreadable: $jErr, distinct commands running it: $($snips.Count)"
$snips.Keys | ForEach-Object { "   command: $($_.Substring(0, [Math]::Min(240, $_.Length)))" }
$exitAware = @($snips.Keys | Where-Object { $_ -match '&&|\|\||\$\?|LASTEXITCODE|ExitCode|set -e|PIPESTATUS' })
"   commands that read the exit status: $($exitAware.Count)"
$exitAware | ForEach-Object { "   EXIT-AWARE: $($_.Substring(0, [Math]::Min(240, $_.Length)))" }
"== done"
