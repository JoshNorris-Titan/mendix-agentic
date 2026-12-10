# SPB-049 spike: one snapshot of both apps. Read-only.
param([string]$Label = 'check')
$suite = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a4df77283c50ba0cd\plugins\mendix-agentic\skills'
"=== $Label $((Get-Date).ToUniversalTime().ToString('o'))"
"row: $(node --no-warnings C:\Users\josh52\AppData\Local\Temp\claude\s\084333056698\scratchpad\row.mjs 11.17.0)"
foreach ($p in 7800, 7801) { "ping $p : $(node $suite\autonomous\scripts\mcp-ping.mjs $p)" }
foreach ($ws in 'C:\Users\Josh\Mendix\spb-072-proof', 'C:\Users\Josh\Mendix\spb-049-proof-b') {
  $lock = "$ws\ameristar\App.mpr.lock"
  $lp = try { (Get-Content -LiteralPath $lock -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { 'none' }
  "lock ($ws): studiopro pid $lp"
}
"studiopro 11.17.0: $((Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'" | Where-Object { $_.ExecutablePath -like '*\11.17.0\*' } | ForEach-Object { $_.ProcessId }) -join ', ')"
$q = netsh http show servicestate view=requestq verbose=no | Out-String
$blocks = $q -split '(?m)^Request queue name:' | Where-Object { $_ -match '/MCP/' }
foreach ($b in $blocks) { $id = [regex]::Match($b, 'ID:\s*(\d+)').Groups[1].Value; $urls = [regex]::Matches($b, 'HTTP://\S+/MCP/') | ForEach-Object { $_.Value }; "mcp listener: pid $id -> $($urls -join ' ')" }
