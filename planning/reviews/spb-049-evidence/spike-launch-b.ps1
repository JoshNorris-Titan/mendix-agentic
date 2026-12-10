# SPB-049 spike: launch the second copy (B) on Studio Pro 11.17.0 at port 7801 while A (spb-072-proof, 7800) is open,
# bypassing only the launchers' "another Studio Pro of the version is open" refusal. Holds the input lock throughout.
$ErrorActionPreference = 'Stop'
$suite = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a4df77283c50ba0cd\plugins\mendix-agentic\skills'
. "$suite\autonomous\scripts\input-lock.ps1"
Assert-UiInputLock
try {
  . "$suite\open-studio-pro\scripts\launch-core.ps1"
  $mpr = 'C:\Users\Josh\Mendix\spb-049-proof-b\ameristar\App.mpr'
  "before: $(node --no-warnings C:\Users\josh52\AppData\Local\Temp\claude\s\084333056698\scratchpad\row.mjs 11.17.0)"
  Set-VersionPort '11.17.0' 7801
  "after write: $(node --no-warnings C:\Users\josh52\AppData\Local\Temp\claude\s\084333056698\scratchpad\row.mjs 11.17.0)"
  $owner = Start-AppInStudioPro 'C:\Program Files\Mendix\11.17.0\modeler\studiopro.exe' @() $mpr 'spb-049-b'
  "lock: B is held by studiopro pid $($owner.Id) at $((Get-Date).ToUniversalTime().ToString('o'))"
  $mcp = Wait-AppMcp 7801
  $mcp.line
  "B answered: $($mcp.ok) at $((Get-Date).ToUniversalTime().ToString('o'))"
  "A on 7800: $(node $suite\autonomous\scripts\mcp-ping.mjs 7800)"
  "row now: $(node --no-warnings C:\Users\josh52\AppData\Local\Temp\claude\s\084333056698\scratchpad\row.mjs 11.17.0)"
} finally { Exit-UiInputLock }
