$src='C:\Users\Josh\code\JoshNorris-Titan\Brookfield\main'
"studiopro running: $(@(Get-Process studiopro -ErrorAction SilentlyContinue).Count)"
$s = git -C $src status --short
"status --short lines: $($s.Count)"
"staged-only (X set, Y blank): $(@($s | Where-Object { $_ -match '^[MADRC] ' }).Count); with unstaged edits (Y set): $(@($s | Where-Object { $_ -match '^.[MD]' }).Count); untracked: $(@($s | Where-Object { $_ -match '^\?\?' }).Count)"
"HEAD: $(git -C $src rev-parse HEAD)"
"origin/main: $(git -C $src rev-parse origin/main)"
git -C $src status -sb | Select-Object -First 1
"notes on HEAD: $(git -C $src notes --ref=mx_metadata show HEAD 2>&1 | Select-Object -First 1)"
"remote: $(git -C $src remote get-url origin)"
exit 0
