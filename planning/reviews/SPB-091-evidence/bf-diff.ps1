$src='C:\Users\Josh\code\JoshNorris-Titan\Brookfield\main'
$now = git -C $src status --porcelain
Compare-Object (Get-Content C:\Users\Josh\sb\bf-status-before.txt) $now | ForEach-Object { "$($_.SideIndicator) $($_.InputObject)" }
exit 0
