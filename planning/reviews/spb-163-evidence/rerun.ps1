# SPB-163 rerun of the SPB-134 follow-up: one real unattended session through session.ps1, started exactly as kickoff.ps1 -Print starts it,
# whose session leaves the mirror's shot daemon running.
$ErrorActionPreference = 'Stop'
$ws = 'C:\Users\Josh\Mendix\spb-starter'
$scripts = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\skills\autonomous\scripts'
$pluginRoot = 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic'
$exe = $null
foreach ($c in @(Get-Command claude -CommandType Application -All -ErrorAction SilentlyContinue)) {
  if ($c.Extension -eq '.exe') { $exe = $c.Source; break }
  if ($c.Extension -ne '.cmd') { continue }
  $m = [regex]::Match((Get-Content -LiteralPath $c.Source -Raw), '"%dp0%\\?([^"]*\\)?claude\.exe"')
  if ($m.Success) { $p = Join-Path (Split-Path -Parent $c.Source) ($m.Groups[1].Value + 'claude.exe'); if (Test-Path -LiteralPath $p) { $exe = $p; break } }
}
if (-not $exe) { throw 'no claude.exe' }
$log = Join-Path $ws ".claude\state\autonomous\kickoff\SPB-163-rerun-$(Get-Date -Format yyyyMMdd-HHmmss).jsonl"
$env:MENDIX_AUTONOMOUS_RUN = 'SPB-134-proof'
$prompt = @'
This is a short practice session (mendix-agentic SPB-163 rerun), not a ticket phase. Do exactly this, then end your turn:
1. With the Bash tool and run_in_background set to true, start the mirror's screenshot daemon: cd "C:/Users/Josh/Mendix/spb-starter/mirror" && npm run shot -- --serve
2. Wait until its output says it is serving (check its output file; give it up to 3 minutes).
3. Take one screenshot through it: cd "C:/Users/Josh/Mendix/spb-starter/mirror" && npm run shot -- Core.Account_Overview --role Administrator
4. Report in one line whether the shot used the daemon, then end your turn. Do NOT stop the daemon, and do not change any file.
'@
$claudeArgs = @('-p', $prompt, '--plugin-dir', $pluginRoot, '--allowedTools', 'mcp__mendix,Bash,PowerShell,Read,Edit,Write,Glob,Grep', '--output-format', 'stream-json', '--verbose', '--include-hook-events')
"start $((Get-Date).ToUniversalTime().ToString('o')) log $log"
& (Join-Path $scripts 'session.ps1') -Exe $exe -Arguments $claudeArgs -Log $log -WorkDir $ws
"exit $LASTEXITCODE at $((Get-Date).ToUniversalTime().ToString('o'))"
Start-Sleep -Seconds 3
"after: $((Get-Date).ToUniversalTime().ToString('o')); the daemon's processes still running (none expected):"
@(Get-CimInstance Win32_Process | Where-Object { "$($_.CommandLine)" -match 'shot(\.mjs)?\b.*--serve|playwright_chromiumdev_profile' } |
  Select-Object ProcessId, ParentProcessId, Name, CommandLine | Format-List | Out-String).Trim()
"(end)"
