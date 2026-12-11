# SPB-091: a hands-off dry run of the clone's suite against the Brookfield workspace, read-only: kickoff.ps1's checks up
# to (not including) start.mjs, the MCP ping, model.mjs finding the token and reading through the model service, and the
# workspace doctor. No ticket started, no session, no writes, no commits, no Jira.
$ErrorActionPreference = 'Continue'
$S = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic-sb\plugins\mendix-agentic'
$A = "$S\skills\autonomous\scripts"
$W = 'C:\Users\Josh\code\JoshNorris-Titan\Brookfield'
$env:MENDIX_WORKSPACE = $W
Set-Location $W
"== git before"; git -C "$W\main" rev-parse --abbrev-ref HEAD; git -C "$W\main" rev-parse HEAD; (git -C "$W\main" status --porcelain | Measure-Object).Count
"== config.mjs (kickoff's first check)"; $json = node --no-warnings "$A\config.mjs" 2>&1; "exit $LASTEXITCODE"; $json
$cfg = ("$json" | ConvertFrom-Json -ErrorAction SilentlyContinue)
if ($cfg) { "app=$($cfg.app) version=$($cfg.version) proven=$($cfg.proven) mcpPort=$($cfg.mcpPort) modelPort=$($cfg.modelPort) commitVia=$($cfg.commitVia)" }
"== kickoff: .mcp.json mendix server"
$mcp = Get-Content "$W\.mcp.json" -Raw | ConvertFrom-Json; "mendix url: $($mcp.mcpServers.mendix.url)"
"== kickoff: pre-approval (interactive only)"
foreach ($f in 'settings.json', 'settings.local.json') { $p = "$W\.claude\$f"; if (Test-Path $p) { $set = Get-Content $p -Raw | ConvertFrom-Json; "$f enabledMcpjsonServers=$(@($set.enabledMcpjsonServers) -join ',') enableAll=$($set.enableAllProjectMcpServers)" } }
"== kickoff: start.mjs NOT run (it would start a ticket and write state); its clean-checkout rule, read-only:"
$dirty = git -C "$W\main" status --porcelain; if ($dirty) { "start.mjs would refuse: the checkout has $(@($dirty).Count) uncommitted change(s)" } else { "checkout clean" }
"== mcp-ping (kickoff's MCP check)"; node "$A\mcp-ping.mjs" $cfg.mcpPort; "exit $LASTEXITCODE"
"== token file"; $tf = "$env:LOCALAPPDATA\mendix-agentic\$($cfg.app).model-token"; if (Test-Path $tf) { "present: $tf, written $((Get-Item $tf).LastWriteTime), port $(((Get-Content $tf -Raw) -split ' ')[0])" } else { "MISSING: $tf" }
"== model.mjs list Projects`$Module (finds the token, reads through the model service)"
$mods = node --no-warnings "$A\model.mjs" list 'Projects$Module' 2>&1; "exit $LASTEXITCODE"; ($mods | Out-String).Substring(0, [Math]::Min(1500, ($mods | Out-String).Length))
"== model.mjs list Microflows`$Microflow (count)"
$mf = node --no-warnings --input-type=module -e "const m=(await import(process.argv[1])).model(); const l=await m.list('Microflows`$Microflow'); console.log('microflows:', l.length)" ([Uri]"$A\model.mjs").AbsoluteUri 2>&1; "exit $LASTEXITCODE"; $mf
"== workspace-doctor.mjs"; node --no-warnings "$S\skills\studio-pro-authoring\scripts\workspace-doctor.mjs" 2>&1; "exit $LASTEXITCODE"
"== git after"; git -C "$W\main" rev-parse --abbrev-ref HEAD; git -C "$W\main" rev-parse HEAD; (git -C "$W\main" status --porcelain | Measure-Object).Count
exit 0
