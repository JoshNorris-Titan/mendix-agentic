$src='C:\Users\Josh\code\JoshNorris-Titan\Brookfield\main'
$now = git -C $src ls-files -s
$env:GIT_INDEX_FILE = 'C:\Users\Josh\sb\brookfield-index.bak'
$before = git -C $src ls-files -s
Remove-Item Env:GIT_INDEX_FILE
"entries before $($before.Count) now $($now.Count)"
$d = Compare-Object $before $now
if ($d) { $d | ForEach-Object { "$($_.SideIndicator) $($_.InputObject)" } } else { "staged blobs identical" }
"vendorlib working-tree changes vs index:"; git -C $src diff --stat -- vendorlib
exit 0
