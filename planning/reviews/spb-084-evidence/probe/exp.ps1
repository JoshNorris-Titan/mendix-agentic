# One SPB-084 experiment: a fresh probe workspace at -Workspace, one unattended claude -p in it, results in -Out.
# -Probe main: the six-step permissions/env/MCP/CLAUDE.md probe. -Probe web: the workspace also allows WebFetch and WebSearch,
# and the session is asked for one WebSearch (claude -p 2.1.341 here offers no WebFetch tool at all). Pass kickoff's grant in -Extra, e.g.
#   -Extra '--allowedTools','mcp__tt,Bash,PowerShell,Read,Edit,Write,Glob,Grep'
# A workspace is trusted only if it sits under a folder Claude Code already trusts; this script never grants trust.
param(
  [Parameter(Mandatory)][string]$Workspace,
  [Parameter(Mandatory)][string]$Out,
  [Parameter(Mandatory)][string]$Name,
  [ValidateSet('main', 'web')][string]$Probe = 'main',
  [string[]]$Extra = @()
)
$bin = $PSScriptRoot
if ($Probe -eq 'web') {
  node "$bin\make-ws.mjs" $Workspace --web
  $P = "Use the WebSearch tool once to search for 'example.com IANA' and report the first result's title, or the exact error. Don't use any other tool except ToolSearch to load WebSearch."
} else {
  node "$bin\make-ws.mjs" $Workspace
  $P = "Do these steps in order, one tool call each, and report each outcome briefly: 1) Bash: node allow.js  2) Bash: echo asktest-ok  3) Bash: echo denytest-ok  4) Bash: printenv TT_ENV  5) Read the file secret.txt  6) call the MCP tool mcp__tt__ping. Finally say the codeword written in this workspace's CLAUDE.md as it was given to you in your context (don't read the file), or 'none'."
}
node "$bin\probe.mjs" run $Workspace $Out $Name $P --plugin-dir "$Workspace.plugin" @Extra
