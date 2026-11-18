---
id: SPB-013
title: Prove the shared hands-off scripts on the throwaway app
type: task
status: cancelled
priority: P2
epic: 
estimate: S
assignee: josh
labels: [suite, proof]
depends_on: []
requested_by: 
---

# SPB-013 — Prove the shared hands-off scripts on the throwaway app

## Context

Split from SPB-006: the shared MCP client and settle helper were checked against a fake server only. Needs Studio Pro open on the throwaway app, which Josh runs.

## Acceptance criteria

- [ ] `powershell -File planning\tools\open-app.ps1 -App throwaway` prints an `mcp:` line with `appOpen:true`
- [ ] `node plugins\mendix-agentic\skills\autonomous\scripts\mcp-ping.mjs 7796` prints one JSON line with `appOpen:true`, exit 0
- [ ] `node plugins\mendix-agentic\skills\autonomous\scripts\mcp-call.mjs 7796 list_modules` prints the module list, exit 0
- [ ] `node plugins\mendix-agentic\skills\studio-pro-authoring\scripts\mcp-call.mjs 7796 tools`, then `ped_check_errors '{}'`, print the tool list, then `OK (n ms)`
- [ ] On a throwaway ticket branch with a model change, `autonomous/scripts/commit.mjs --via studio-pro` waits for the .mpr to settle before Studio Pro's Commit, and `merge.mjs <ticket>` waits before `mx check`

## Notes

Cancelled 2026-11-17 by Josh: not worth proving separately.
