---
id: SPB-002
title: Trim the shell-write guard to the plain cases
type: chore
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite, cut-review]
depends_on: []
requested_by: 
---

# SPB-002 — Trim the shell-write guard to the plain cases

## Context

Josh is the only user and accepts occasional mistakes. guard-exec.mjs (~1,068 lines) parses shell commands to block writes into the checkout; ~300 lines cover exotic write forms (.NET IO.File, -EncodedCommand, junction following, PowerShell parameter-prefix binding). From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [x] Exotic-case handling removed from hooks/guard-exec.mjs (and shell-read.mjs where only it used it); mxcli/mx write refusals and plain redirect/cp/mv/rm/Set-Content checks kept
- [x] Tests for removed cases removed; plugin tests pass
- [x] Diff reviewed by a fresh no-context subagent

## Notes

**Evidence (2026-11-16).** guard-exec.mjs 1,068 → 862 lines; exotic cases removed, mxcli/mx and plain forms kept; guard-exec.test.mjs 14/14. Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
