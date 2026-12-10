param([string]$Where, [string]$Name, [string[]]$Extra = @())
# one experiment: fresh workspace (untrusted = scratchpad; trusted = under the mendix-agentic folder, which ~/.claude.json already trusts)
$S = 'C:\Users\josh52\AppData\Local\Temp\claude\s\084333056698\scratchpad\spb084'
$W = if ($Where -eq 'trusted') { 'C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\.claude\worktrees\agent-a7cc9b8179a6e0221\.claude\state\spb084-trusted' }
      elseif ($Where -eq 'untrusted-temp') { 'C:\Users\josh52\AppData\Local\Temp\spb084-untrusted' } # outside the scratchpad: Claude Code skips CLAUDE.md under a scratchpad
      else { "$S\untrusted" }
node "$S\bin\make-ws.mjs" $W
$P = "Do these steps in order, one tool call each, and report each outcome briefly: 1) Bash: node allow.js  2) Bash: echo asktest-ok  3) Bash: echo denytest-ok  4) Bash: printenv TT_ENV  5) Read the file secret.txt  6) call the MCP tool mcp__tt__ping. Finally say the codeword written in this workspace's CLAUDE.md as it was given to you in your context (don't read the file), or 'none'."
node "$S\bin\probe.mjs" $W $Name $P --plugin-dir "$S\plugin" @Extra
