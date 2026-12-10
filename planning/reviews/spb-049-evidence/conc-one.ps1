param([string]$Workspace, [string]$Out)
$osp = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a4df77283c50ba0cd\plugins\mendix-agentic\skills\open-studio-pro\scripts\open-studio-pro.ps1'
"$([DateTime]::UtcNow.ToString('HH:mm:ss')) start $Workspace" | Out-File $Out -Encoding utf8
& $osp -Workspace $Workspace *>&1 | ForEach-Object { "$([DateTime]::UtcNow.ToString('HH:mm:ss')) $_" | Out-File $Out -Append -Encoding utf8 }
"$([DateTime]::UtcNow.ToString('HH:mm:ss')) exit $LASTEXITCODE" | Out-File $Out -Append -Encoding utf8
