# passive: Studio Pro's top-level window titles, each change with its time. Presses nothing.
param([string]$Mpr, [string]$Stop, [string]$Out)
. 'C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-312-combine-boxes/plugins/mendix-agentic/skills/autonomous/scripts/main-window.ps1'
. 'C:/Users/Josh/code/JoshNorris-Titan/mendix-agentic/.claude/worktrees/spb-312-combine-boxes/plugins/mendix-agentic/skills/autonomous/scripts/close-save.ps1'
$id = (Get-Content "$Mpr.lock" -Raw | ConvertFrom-Json).ProcessId; $was = 'x'
while (-not (Test-Path $Stop) -and (Get-Process -Id $id -ErrorAction SilentlyContinue)) {
  $now = @([CloseWindows]::Of($id) | Where-Object { $_.Title -and $_.Title -notlike 'Throwaway*' -and $_.Title -ne 'Notification Stack' } | ForEach-Object { $_.Title }) -join ' + '
  if ($now -ne $was) { [IO.File]::AppendAllText($Out, "$((Get-Date).ToString('HH:mm:ss.f')) [$now]`n"); $was = $now }
  Start-Sleep -Milliseconds 150
}
