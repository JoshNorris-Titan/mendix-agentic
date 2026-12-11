# SPB-093: one launch through the suite's own launcher (open-studio-pro.ps1, this worktree's), every line time-stamped.
param([string]$Workspace, [string]$Out)
$wt = (Resolve-Path "$PSScriptRoot\..\..\..\..").Path
$osp = "$wt\plugins\mendix-agentic\skills\open-studio-pro\scripts\open-studio-pro.ps1"
"$([DateTime]::UtcNow.ToString('HH:mm:ss')) start $Workspace" | Out-File $Out -Encoding utf8
& $osp -Workspace $Workspace *>&1 | ForEach-Object { "$([DateTime]::UtcNow.ToString('HH:mm:ss')) $_" | Out-File $Out -Append -Encoding utf8 }
"$([DateTime]::UtcNow.ToString('HH:mm:ss')) exit $LASTEXITCODE" | Out-File $Out -Append -Encoding utf8
