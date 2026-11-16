---
id: SPB-002
title: Trim the shell-write guard to the plain cases
type: chore
status: in-progress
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

- [ ] Exotic-case handling removed from hooks/guard-exec.mjs (and shell-read.mjs where only it used it); mxcli/mx write refusals and plain redirect/cp/mv/rm/Set-Content checks kept
- [ ] Tests for removed cases removed; plugin tests pass
- [ ] Diff reviewed by a fresh no-context subagent

## Notes
