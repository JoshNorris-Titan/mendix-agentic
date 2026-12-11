$src='C:\Users\Josh\code\JoshNorris-Titan\Brookfield\main'
git -C $src status --porcelain | Out-File -Encoding utf8 C:\Users\Josh\sb\bf-status-after.txt
if ((Get-Content C:\Users\Josh\sb\bf-status-before.txt -Raw) -eq (Get-Content C:\Users\Josh\sb\bf-status-after.txt -Raw)) { "git status: same as before (177 lines)" } else { "GIT STATUS DIFFERS"; Compare-Object (Get-Content C:\Users\Josh\sb\bf-status-before.txt) (Get-Content C:\Users\Josh\sb\bf-status-after.txt) | ForEach-Object { "$($_.SideIndicator) $($_.InputObject)" } }
"index same: $((Get-FileHash "$src\.git\index").Hash -eq (Get-FileHash C:\Users\Josh\sb\brookfield-index.bak).Hash)"
"mpr hash: $((Get-FileHash "$src\App.mpr").Hash)"
"branch $(git -C $src rev-parse --abbrev-ref HEAD) head $(git -C $src rev-parse HEAD)"
$diff = robocopy C:\Users\Josh\sb\brookfield-backup $src /L /MIR /XD .git deployment node_modules /NJH /NJS /NP /NDL
"files differing from the backup (robocopy /L):"; $diff | Where-Object { $_.Trim() }
"studiopro: $(@(Get-Process studiopro -ErrorAction SilentlyContinue).Count)"
exit 0
