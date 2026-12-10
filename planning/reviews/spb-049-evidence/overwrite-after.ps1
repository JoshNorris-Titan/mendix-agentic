# SPB-049 guard proof: stands in for another open Studio Pro's whole-row write-back. Waits until the watched launch has
# written its port, then writes the other app's port (7801) over it, as B's Preferences OK / A's start-up save did.
param([string]$Watch, [int]$Port = 7801, [int]$DelaySeconds = 3)
$until = (Get-Date).AddMinutes(5)
do { Start-Sleep -Milliseconds 200; $t = Get-Content $Watch -Raw -ErrorAction SilentlyContinue } until ($t -match 'port: \{' -or (Get-Date) -gt $until)
Start-Sleep -Seconds $DelaySeconds
"$([DateTime]::UtcNow.ToString('HH:mm:ss.fff')) overwrite: $(node --no-warnings 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a4df77283c50ba0cd\plugins\mendix-agentic\skills\autonomous\scripts\set-mcp-port.mjs' 11.17.0 $Port)"
Start-Sleep -Seconds 2
"$([DateTime]::UtcNow.ToString('HH:mm:ss.fff')) row 2 s later: $(node --no-warnings 'C:\Users\josh52\AppData\Local\Temp\claude\s\084333056698\scratchpad\row.mjs')"
