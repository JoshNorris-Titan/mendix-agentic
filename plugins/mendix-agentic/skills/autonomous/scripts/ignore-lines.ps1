# Studio Pro adds the ignore lines it misses to the app's .gitignore as its Commit window opens. When no commit comes of it, they
# are cut off again: only when the file is what it was plus nothing but such lines, and only when it ignored the app's lock and
# backup files before (else leaving them out would make those two part of the ticket). Seen on 11.12.2 to 11.18.0, and in the
# history of three apps; any other line leaves the file alone, and gate-result.mjs then names it.
# Dot-sourced by save-app.ps1 and sp-commit.ps1. vc.mjs, whose Commit window is sp-merge.ps1's, runs it (SPB-305):
# powershell -File ignore-lines.ps1 -IgnoreMpr <the .mpr> -IgnoreWas <what .gitignore was, base64>
param([string]$IgnoreMpr, [string]$IgnoreWas)   # not $Mpr: dot-sourced, this would empty the caller's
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
# around a commit through the window: what .gitignore and HEAD were, and, no commit made since, the lines cut off. Neither throws
function Get-IgnoreBefore([string]$mprPath) {
  $was = $null; try { $was = [IO.File]::ReadAllBytes((Join-Path (Split-Path -Parent $mprPath) '.gitignore')) } catch {}
  $head = try { "$(& git -C (Split-Path -Parent $mprPath) rev-parse HEAD 2>$null)" } catch { '' }
  if ($null -ne $was -and $head) { @{ Mpr = $mprPath; Was = $was; Head = $head } }
}
function Restore-IgnoreBefore($before) {
  if (-not $before) { return }
  try { if ("$(& git -C (Split-Path -Parent $before.Mpr) rev-parse HEAD 2>$null)" -eq $before.Head) { Undo-IgnoreLinesOf $before.Mpr $before.Was } } catch {}
}
if ($IgnoreMpr) { Undo-IgnoreLinesOf $IgnoreMpr ([Convert]::FromBase64String($IgnoreWas)) }
