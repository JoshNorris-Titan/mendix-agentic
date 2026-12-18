hostname
foreach ($w in 'C:\Users\Josh\Mendix\Ameristar Orion X', 'C:\Users\Josh\Mendix\spb-1115-proof', 'C:\Users\Josh\Mendix\spb-1115-proof-b') {
  "=== $w\main\.claude"
  $d = Join-Path $w 'main\.claude'
  if (-not (Test-Path -LiteralPath $d)) { 'absent'; continue }
  Get-ChildItem -Force -Recurse -LiteralPath $d | ForEach-Object { "{0}  {1}  {2}" -f $_.FullName, ($(if ($_.PSIsContainer) { 'dir' } else { $_.Length })), $_.LastWriteTime }
  'files: ' + @(Get-ChildItem -Force -Recurse -File -LiteralPath $d).Count
  'tracked: ' + @(git -C (Join-Path $w 'main') ls-files -- .claude).Count
  $null = git -C (Join-Path $w 'main') check-ignore -q .claude; 'check-ignore exit: ' + $LASTEXITCODE
}
