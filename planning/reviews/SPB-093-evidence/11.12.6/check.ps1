# SPB-093: one snapshot of both 11.12.6 copies (A = spb-throwaway on 7804/8805, B = spb-throwaway-b on 7805/8806). Read-only.
param([string]$Label = 'check', [switch]$Prove)
$wt = (Resolve-Path "$PSScriptRoot\..\..\..\..").Path
$suite = "$wt\plugins\mendix-agentic\skills"
"=== $Label $((Get-Date).ToUniversalTime().ToString('o'))"
$os = Get-CimInstance Win32_OperatingSystem
"memory: free $([int]($os.FreePhysicalMemory / 1KB)) MB of $([int]($os.TotalVisibleMemorySize / 1KB)) MB"
Get-CimInstance Win32_Process -Filter "Name='studiopro.exe'" | ForEach-Object { "studiopro pid $($_.ProcessId) $(if ($_.ExecutablePath -match '\\Mendix\\([\d.]+)\\') { $Matches[1] }) ws $([int]($_.WorkingSetSize / 1MB)) MB" }
"row: $(node --no-warnings $PSScriptRoot\..\row.mjs 11.12.6)"
foreach ($p in 7804, 7805) { "mcp $p : $(node $suite\autonomous\scripts\mcp-ping.mjs $p)" }
foreach ($app in 'throwaway-1126-a', 'throwaway-1126-b') { "model $app : $(node --no-warnings $PSScriptRoot\..\model-ping.mjs $app)" }
$ns = netstat -ano -p TCP | Select-String 'LISTENING' | Where-Object { $_ -match ':(8805|8806)\s' }
foreach ($l in $ns) { "model listener: $(($l -replace '\s+', ' ').Trim())" }
foreach ($ws in 'C:\Users\josh52\Mendix\spb-throwaway', 'C:\Users\josh52\Mendix\spb-throwaway-b') {
  $lock = "$ws\SPB Throwaway.mpr.lock"
  $lp = try { (Get-Content -LiteralPath $lock -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { 'none' }
  "lock ($ws): studiopro pid $lp"
  if ($Prove) { Push-Location $ws; "which-app:"; node "$suite\studio-pro-authoring\scripts\which-app.mjs" 2>&1 | ForEach-Object { "  $_" }; "  exit $LASTEXITCODE"; Pop-Location }
}
# who serves each MCP and model port: Windows' HTTP listener table (both go through http.sys, so netstat shows pid 4)
$q = netsh http show servicestate view=requestq verbose=no | Out-String
foreach ($b in ($q -split '(?m)^Request queue name:')) {
  $urls = @([regex]::Matches($b, 'HTTP://[^\s:]+:(7804|7805|8805|8806)[/:]\S*') | ForEach-Object { $_.Value })
  if ($urls.Count) { "listener: pid $([regex]::Match($b, 'ID:\s*(\d+)').Groups[1].Value) -> $($urls -join ' ')" }
}
