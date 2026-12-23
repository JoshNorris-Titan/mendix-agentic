# Kicks off a ticket on the box, in the order that keeps the session's mendix MCP tools: start the ticket (start.mjs),
# get its app open in Studio Pro with MCP answering, and only then start the Claude session in the app's workspace.
# A session started before Studio Pro answers never gets its mcp__mendix__ tools, and opening Studio Pro afterwards
# doesn't bring them back.
# Steps: refuse unless the workspace has switched the autonomous mode on (config.mjs), its Studio Pro version is proven
# (or -Unproven, for an onboarding's own proof runs), its .mcp.json has a server named mendix on the app's port and,
# for an interactive session, its settings pre-approve that server; start.mjs (skipped with -Resume, which instead
# needs the ticket already started and current); if the app is already open its MCP must answer, else open it with
# open-app.ps1; check MCP once more with mcp-ping.mjs; trust the workspace in Claude Code unless it opts out
# (lib/workspace-trust.mjs, trustWorkspace); start the session, marked as a run's (MENDIX_AUTONOMOUS_RUN, which
# the approval hook binds to) and, for a workspace that doesn't enable the plugin itself, with the plugin loaded.
# Settings come from the workspace's .claude/mendix-project.json (config.mjs), as for every script here. Run it from
# the workspace, or set MENDIX_WORKSPACE.
# Usage: powershell -File kickoff.ps1 -Ticket <ticket> [-Branch] [-Restart | -Resume] [-Prompt '<first message>'] [-Unproven]
#        [-Print]   (-Print runs the session unattended with -p, logging its stream-json, hook events included, to
#                    <workspace>\.claude\state\autonomous\kickoff\<ticket>-<time>.jsonl; it needs -Prompt)
#        [-SessionId <id>]   (with -Resume -Print: continue that session rather than start one, as run.mjs does
#                    after an approval)
param([Parameter(Mandatory)][string]$Ticket, [switch]$Branch, [switch]$Restart, [switch]$Resume, [string]$Prompt = '', [switch]$Print,
  [string]$SessionId = '', [switch]$Unproven)
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$tools = $here
function Refuse($why) { Write-Host "REFUSED: $why"; exit 1 }
# Windows PowerShell can turn a native command's stderr into errors, which 'Stop' would throw on; run them under
# 'Continue' and judge them by their exit code
function Native([scriptblock]$run) { $ErrorActionPreference = 'Continue'; & $run }
if ($Ticket -notmatch '^[A-Za-z0-9._-]+$') { Refuse "'$Ticket' isn't a ticket id" }
if ($Restart -and $Resume) { Refuse '-Restart and -Resume contradict each other' }
if ($Branch -and $Resume) { Refuse '-Branch only applies when a ticket starts; leave it out with -Resume' }
if ($SessionId -and -not ($Resume -and $Print)) { Refuse '-SessionId continues a session, so it needs -Resume and -Print' }
if ($SessionId -and $SessionId -notmatch '^[0-9a-f-]{36}$') { Refuse "'$SessionId' isn't a session id" }
if ($Print -and -not $Prompt) { Refuse '-Print needs -Prompt: an unattended session has nothing else to start from' }
# Windows PowerShell passes a native argument's double quotes through unescaped, so claude would get a split prompt
if ($Prompt -match '"') { Refuse 'the prompt has a double quote, which would reach the session garbled; use single quotes' }
if ($Prompt -match '^\s*-') { Refuse "the prompt starts with '-', which the session would read as an option" }
$wt = Get-Command wt.exe -ErrorAction SilentlyContinue
if (-not $Print -and -not $wt) { Refuse 'Windows Terminal (wt.exe) is missing, and a console started from here can stay hidden; use -Print' }

$json = Native { node --no-warnings (Join-Path $here 'config.mjs') 2>&1 }
if ($LASTEXITCODE -ne 0) { Refuse ("$json" -replace '^REFUSED: ', '') }
$cfg = "$json" | ConvertFrom-Json
$a = @{ mpr = $cfg.mpr; port = $cfg.mcpPort }
# the no-person routes were proven per Studio Pro version; on any other a run would find out the hard way
# Studio Pro commits to the branch it's on, so a commit through it needs the ticket's branch from the start; without
# one the run would only find out at the commit, after both approvals
if ($cfg.commitVia -eq 'studio-pro' -and -not $Resume -and -not $Branch) {
  Refuse "this workspace commits through Studio Pro (autonomous.commitVia), which needs the ticket on its own branch from the start; add -Branch (run.mjs --branch)"
}
if (-not $cfg.proven -and -not $Unproven) {
  Refuse "Studio Pro $($cfg.version) isn't one the autonomous mode's routes are proven on (lib/studio-pro-versions.mjs, handsOff); prove them in this project's onboarding, or -Unproven for its proof runs"
}

# the session reaches Studio Pro only through the workspace's .mcp.json, and its tools are mcp__mendix__* only when
# the server is named mendix, which the allow rule and the hooks match on
$mcpFile = Join-Path $cfg.workspace '.mcp.json'
if (-not (Test-Path -LiteralPath $mcpFile)) { Refuse "the workspace $($cfg.workspace) has no .mcp.json, so a session there can't reach Studio Pro" }
$server = (Get-Content -LiteralPath $mcpFile -Raw | ConvertFrom-Json).mcpServers.mendix
if (-not $server -or $server.url -notmatch ":$($a.port)/") { Refuse "$mcpFile has no server named mendix on port $($a.port), the mcpPort in .claude/mendix-project.json" }
# an interactive session asks before using a .mcp.json server that isn't pre-approved, and waits there for a person
# (-p doesn't ask)
if (-not $Print) {
  $approved = $false; $disabled = $false
  foreach ($f in 'settings.json', 'settings.local.json') {
    $p = Join-Path $cfg.workspace ".claude\$f"
    if (-not (Test-Path -LiteralPath $p)) { continue }
    $s = Get-Content -LiteralPath $p -Raw | ConvertFrom-Json
    if ($s.enableAllProjectMcpServers -or @($s.enabledMcpjsonServers) -contains 'mendix') { $approved = $true }
    if (@($s.disabledMcpjsonServers) -contains 'mendix') { $disabled = $true }
  }
  if ($disabled) { Refuse "the workspace's .claude settings disable the mendix MCP server (disabledMcpjsonServers)" }
  if (-not $approved) { Refuse "the workspace's .claude\settings.json doesn't pre-approve the mendix MCP server (`"enabledMcpjsonServers`": [`"mendix`"]), so a session would stop and ask" }
}

# a Windows question on the screen would only be found when it's time to run the app (SPB-273). A new ticket isn't started
# on it; a run that is already under way goes on, and its session parks if it meets it (reference/run.md)
$question = @(Native { powershell -NoProfile -File (Join-Path $here 'windows-prompt.ps1') -Action check 2>&1 | ForEach-Object { "$_" } } | Where-Object { $_ -match '^BLOCKED-BY-PROMPT: ' })
if ($question.Count) { if ($Resume) { "WARNING: $($question[0])" } else { Refuse "$($question[0]) No ticket was started" } }

$state = Join-Path (Split-Path -Parent $cfg.currentTicketFile) "tickets\$Ticket.json"
if ($Resume) {
  if (-not (Test-Path -LiteralPath $state)) { Refuse "$Ticket was never started, so there's nothing to resume; leave out -Resume" }
  $current = (Get-Content -LiteralPath $cfg.currentTicketFile -Raw -ErrorAction SilentlyContinue)
  if ("$current".Trim() -ne $Ticket) { Refuse "the box's current ticket is '$("$current".Trim())', not $Ticket" }
  "resume: $Ticket"
} else {
  $startArgs = @($Ticket) + @(if ($Branch) { '--branch' }) + @(if ($Restart) { '--restart' })
  # start.mjs prints its own REFUSED line; Studio Pro must be closed for --branch, which is why this comes first
  $out = Native { node (Join-Path $here 'start.mjs') @startArgs 2>&1 | ForEach-Object { "$_" } }
  if ($LASTEXITCODE -ne 0) { Write-Host ($out -join "`n"); exit 1 }
  $out
}
# from here the ticket is started, so a rerun after a refusal is a resume
$rerun = "no session was started; once that's fixed, rerun with -Resume"

$lock = "$($a.mpr).lock"
$id = try { (Get-Content -LiteralPath $lock -Raw -ErrorAction Stop | ConvertFrom-Json).ProcessId } catch { $null }
$owner = if ($id) { Get-Process -Id $id -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'studiopro' } }
if ($owner) {
  "app: $($cfg.app) is already open (studiopro pid $($owner.Id))"
} else {
  # open-app.ps1 refuses while another Studio Pro of the version is open and waits for MCP itself
  Native { powershell -NoProfile -File (Join-Path $tools 'open-app.ps1') -App $cfg.app 2>&1 | ForEach-Object { "$_" } }
  if ($LASTEXITCODE -ne 0) { Refuse "Studio Pro didn't open $($cfg.app) with its MCP answering (see above); $rerun" }
}
$ping = Native { node (Join-Path $tools 'mcp-ping.mjs') $a.port }
if ($LASTEXITCODE -ne 0) { Refuse "Studio Pro's MCP on port $($a.port) isn't answering with $($cfg.app) open ($ping); $rerun" }
"mcp: $ping"

# Trust the workspace in Claude Code before the session starts (claude reads trust at startup), unless the project
# opts out with trustWorkspace: false (a proof copy, the throwaway or a *-proof copy, opts out unless it sets
# trustWorkspace: true; SPB-115). workspace-trust.mjs is the suite's one writer of ~/.claude.json: it changes
# only this workspace's entry and keeps a backup. A failure is only a warning: the run's own --allowedTools below
# still gives a run what it needs, and claude prints which allow entries it ignored.
# It gets 60 s (its lock wait is 10 s); past that it is stopped, so it can never hang a run.
$trustScript = Join-Path $here '..\..\..\lib\workspace-trust.mjs'
$tp = New-Object Diagnostics.ProcessStartInfo 'node'
$tp.Arguments = "--no-warnings `"$trustScript`" --workspace `"$($cfg.workspace)`""
$tp.UseShellExecute = $false; $tp.RedirectStandardOutput = $true; $tp.RedirectStandardError = $true; $tp.CreateNoWindow = $true
$tproc = [Diagnostics.Process]::Start($tp)
$tout = $tproc.StandardOutput.ReadToEndAsync(); $terr = $tproc.StandardError.ReadToEndAsync()
if (-not $tproc.WaitForExit(60000)) {
  try { $tproc.Kill() } catch {}
  "trust: workspace-trust.mjs didn't finish in 60 s and was stopped (WARNING: going on; the project's permissions.allow won't apply to this session)"
} else {
  $trust = ("$($tout.Result)$($terr.Result)").Trim()
  if ($tproc.ExitCode -ne 0) { "$trust (WARNING: going on; the project's permissions.allow won't apply to this session)" } else { $trust }
}

$logDir = Join-Path $cfg.stateDir 'kickoff'
New-Item -ItemType Directory -Force $logDir | Out-Null
$stamp = "$Ticket-$(Get-Date -Format yyyyMMdd-HHmmss)"
# the approval hook binds only sessions carrying this mark, so Josh's own sessions in the workspace keep its own gates
$env:MENDIX_AUTONOMOUS_RUN = $Ticket
# a workspace that doesn't enable the plugin itself gets it in the run's sessions only (setup.mjs --load-plugin)
$pluginRoot = (Resolve-Path (Join-Path $here '..\..\..')).Path
$plugin = @(if ($cfg.loadPlugin) { '--plugin-dir', $pluginRoot })
if ($Print) {
  $log = Join-Path $logDir "$stamp.jsonl"
  # session.ps1 starts claude itself, so it needs the program, not npm's claude.cmd or claude.ps1 that run it
  # in PATH order, as typing claude would find it: a claude.exe, or the claude.exe an npm claude.cmd runs
  $exe = $null
  foreach ($c in @(Get-Command claude -CommandType Application -All -ErrorAction SilentlyContinue)) {
    if ($c.Extension -eq '.exe') { $exe = $c.Source; break }
    if ($c.Extension -ne '.cmd') { continue }
    $m = [regex]::Match((Get-Content -LiteralPath $c.Source -Raw), '"%dp0%\\?([^"]*\\)?claude\.exe"')
    # only a claude.exe: a JS shim's first quoted exe is node.exe, which would read the prompt as code
    if ($m.Success) { $p = Join-Path (Split-Path -Parent $c.Source) ($m.Groups[1].Value + 'claude.exe'); if (Test-Path -LiteralPath $p) { $exe = $p; break } }
  }
  if (-not $exe) { Refuse "no claude.exe found on the PATH or behind an npm claude.cmd (a claude that runs through node's cli.js isn't supported here; update it); $rerun" }
  "session: unattended in $($cfg.workspace), log $log"
  $cont = @(if ($SessionId) { '--resume', $SessionId })
  # an unattended session can't answer a permission prompt, so it gets the tools a run uses here, for this session
  # only; the workspace's own settings stay as Josh set them. The plugin's hooks still guard every call.
  # Workflow(mendix-agentic:model-review): the Code Reviewer's review runs as the suite's model-review workflow, which -p otherwise
  # refuses with "Review dynamic workflow before running" (SPB-076's run fell back to launching the reviewers one by
  # one). Scoped to that one workflow: any other named workflow, or an inline script, is still refused (tested on
  # claude 2.1.341, spb-076-evidence/workflow-allowed-tools.txt).
  # This list is all a run relies on. In a workspace Josh never trusted in Claude Code, claude drops the project's
  # permissions.allow (and, per the docs, permissions.additionalDirectories) (stderr, shown in this script's output: "Ignoring N
  # permissions.allow entries ... has not been trusted") and keeps the rest of its settings: ask and deny rules,
  # defaultMode, env, hooks, .mcp.json servers, skills, CLAUDE.md, --plugin-dir hooks.
  # The trust step above (lib/workspace-trust.mjs) trusts the workspace unless it opts out (trustWorkspace: false; a
  # proof copy, the throwaway or a *-proof copy by its folder name, opts out unless it sets true: SPB-115), so
  # the project's own allow list applies on top of this one: Josh's decision (SPB-103, SPB-105), reversing SPB-084's
  # "never trust from here". An opted-out workspace gets this list alone, as before.
  # WebSearch: Josh approved web searches in hands-off runs (SPB-102, SPB-104); an untrusted workspace's allow list
  # can't grant it (SPB-084 E8), so it is on the run's own list. WebFetch is not on this list (SPB-084 found this
  # claude's -p sessions didn't offer it). A trusted workspace whose own allow list has WebFetch (the starter's
  # settings.json does) still grants it to a run through that list; opt out with trustWorkspace: false to keep it off.
  $allowed = 'mcp__mendix,Bash,PowerShell,Read,Edit,Write,Glob,Grep,WebSearch,Workflow(mendix-agentic:model-review)'
  # claude writes its stream-json (UTF-8, no BOM) straight into the log. session.ps1 returns when the session exits,
  # even if something it started is still running, stops what it left running and prints a line for each
  $claudeArgs = @('-p', $Prompt) + $cont + $plugin + @('--allowedTools', $allowed, '--output-format', 'stream-json', '--verbose', '--include-hook-events')
  & (Join-Path $here 'session.ps1') -Exe $exe -Arguments $claudeArgs -Log $log -WorkDir $cfg.workspace
  if ($LASTEXITCODE -ne 0) { Refuse "the session ended with exit $LASTEXITCODE; see $log" }
  "session: finished; log $log"
} else {
  # Start-Process 'claude' resolves to npm's claude.ps1 and opens it in Notepad, so run it in a PowerShell window that
  # stays open. The prompt goes in a file the window reads, so no part of it is ever run as PowerShell.
  # the window doesn't inherit this script's environment, so the run's mark is set in its own command
  $cmd = "`$env:MENDIX_AUTONOMOUS_RUN = '$Ticket'; claude"
  if ($cfg.loadPlugin) { $cmd += " --plugin-dir '$($pluginRoot.Replace("'", "''"))'" }
  if ($Prompt) {
    $promptFile = Join-Path $logDir "$stamp.prompt.txt"
    [IO.File]::WriteAllText($promptFile, $Prompt, (New-Object Text.UTF8Encoding $false))
    $cmd += " ([IO.File]::ReadAllText('$($promptFile.Replace("'", "''"))'))"
  }
  # the window stays open; a session Josh starts in it afterwards is his own, so the mark goes with the run's
  $cmd += '; Remove-Item Env:MENDIX_AUTONOMOUS_RUN'
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($cmd))
  # started from a hidden shell (an agent's tool call), a plain Start-Process console stays hidden even with
  # -WindowStyle Normal; Windows Terminal opens its own window. The session finds its settings from its own folder,
  # so it doesn't depend on this script's environment reaching it.
  Start-Process $wt.Source -ArgumentList @('-w', 'new', '-d', "`"$($cfg.workspace)`"", 'powershell', '-NoExit', '-NoProfile', '-EncodedCommand', $encoded) | Out-Null
  "session: started in a new Windows Terminal window in $($cfg.workspace)"
}
