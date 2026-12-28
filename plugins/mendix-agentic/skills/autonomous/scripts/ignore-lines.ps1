# Studio Pro adds the ignore lines it misses to the app's .gitignore as its Commit window opens. When no commit comes of it, they
# are cut off again: only when the file is what it was plus nothing but such lines, and only when it ignored the app's lock and
# backup files before (else leaving them out would make those two part of the ticket). Seen on 11.12.2 to 11.18.0, and in the
# history of three apps; any other line leaves the file alone, and gate-result.mjs then names it.
# Dot-sourced by save-app.ps1 and sp-commit.ps1. vc.mjs, whose Commit window is sp-merge.ps1's, runs it (SPB-305):
# powershell -File ignore-lines.ps1 -IgnoreMpr <the .mpr> -IgnoreFrom <a folder with the files "was", what .gitignore was, and "said",
# how the commit ended>. It cuts them off only when those words prove that no commit is coming (Test-NoCommitComing).
param([string]$IgnoreMpr, [string]$IgnoreFrom)   # not $Mpr: dot-sourced, this would empty the caller's
# uses the caller's $ignore (the file) and $app (the .mpr's name)
function Undo-IgnoreLines([byte[]]$was) {
  $theirs = "/$app.bak", "/$app.lock", '/maia/attachments/', '/*.launch', '/.classpath', '/.project', '/.svn/', '.DS_Store', '/modeler-merge-marker',
    '/project-settings.user.json', '/deployment/', '/packages/', '/releases/', '/.mendix-cache/', '/nativemobile/builds/', '/vendorlib/temp/', '/mprcontents/mprjournal*',
    '/javasource/*/proxies/', '/javasource/system/', 'modules/javasource/*/proxies/*', 'modules/javasource/system/*', '/**/node_modules/', '!/javascriptsource/**/node_modules/',
    'theme-cache/web/theme.compiled.css', 'theme-cache/web/theme.compiled.css.map'
  $s = $null
  try {
    $s = New-Object IO.FileStream($ignore, 'Open', 'ReadWrite', 'Read'); if ($s.Length -le $was.Length) { return }
    $now = New-Object byte[] $s.Length; $at = 0; while ($at -lt $now.Length -and ($n = $s.Read($now, $at, $now.Length - $at))) { $at += $n }
    for ($i = 0; $i -lt $was.Length; $i++) { if ($now[$i] -ne $was[$i]) { return } }
    $utf8 = [Text.Encoding]::UTF8; $old = @($utf8.GetString($was) -split '\r?\n'); $added = $utf8.GetString($now, $was.Length, $now.Length - $was.Length)
    foreach ($x in 'lock', 'bak') { if (-not @($old | Where-Object { $_.Trim() -in "*.mpr.$x", "/*.mpr.$x", "$app.$x", "/$app.$x" }).Count) { return } }
    if ($old[-1] -and $added -notmatch '^\r?\n') { return }   # it went on in the last line
    $lines = @($added -split '\r?\n' | Where-Object { $_ }); if (-not $lines.Count -or @($lines | Where-Object { $_ -notin $theirs }).Count) { return }
    $s.SetLength($was.Length)
  } catch {} finally { if ($s) { $s.Dispose() } }   # read-only, hidden or held open: left as it is
}
function Undo-IgnoreLinesOf([string]$mprPath, [byte[]]$was) {
  $ignore = Join-Path (Split-Path -Parent $mprPath) '.gitignore'; $app = Split-Path -Leaf $mprPath
  Undo-IgnoreLines $was
}
# Do these words, how a commit through the window ended, prove that none was made and none is coming? Only the suite's own of a
# commit it stopped before or instead of its button. A wait that ran out, a window still open, a Sign In box (Studio Pro can carry on
# after it, SPB-243) and any words not known here prove nothing: a commit under way would take .gitignore without the lines
function Test-NoCommitComing([string]$said) {
  if ($said -match 'still open|didn''t finish|may still|is unknown|sign in') { return $false }
  $said -match 'was cancelled before its button was pressed|\bERRORS: |Answered No; nothing was committed|\bUNSAVED: '
}
# around a commit through the window: what .gitignore and HEAD were, and, no commit made since and none coming by $said, the lines
# cut off. $busy: a look that says whether a window of a commit is open. Neither throws. $true when lines Studio Pro added stay; a file
# it made where there was none stays too, since what it held of its own can't be told from a person's
function Get-IgnoreBefore([string]$mprPath) {
  $was = $null; try { $was = [IO.File]::ReadAllBytes((Join-Path (Split-Path -Parent $mprPath) '.gitignore')) } catch {}
  $head = try { "$(& git -C (Split-Path -Parent $mprPath) rev-parse HEAD 2>$null)" } catch { '' }
  if ($head) { @{ Mpr = $mprPath; Was = $was; Head = $head } }
}
function Restore-IgnoreBefore($before, [string]$said, [scriptblock]$busy = { $false }) {
  if (-not $before) { return $false }
  try {
    $dir = Split-Path -Parent $before.Mpr
    if ($null -eq $before.Was) { return (Test-Path -LiteralPath (Join-Path $dir '.gitignore')) -and "$(& git -C $dir rev-parse HEAD 2>$null)" -eq $before.Head }
    $size = { (Get-Item -LiteralPath (Join-Path $dir '.gitignore') -Force).Length }
    if ("$(& git -C $dir rev-parse HEAD 2>$null)" -ne $before.Head -or (& $size) -le $before.Was.Length) { return $false }
    if ((Test-NoCommitComing $said) -and -not (& $busy)) { Undo-IgnoreLinesOf $before.Mpr $before.Was }
    (& $size) -gt $before.Was.Length
  } catch { $false }
}
if ($IgnoreMpr -and (Test-NoCommitComing ([IO.File]::ReadAllText((Join-Path $IgnoreFrom 'said'))))) { Undo-IgnoreLinesOf $IgnoreMpr ([IO.File]::ReadAllBytes((Join-Path $IgnoreFrom 'was'))) }
