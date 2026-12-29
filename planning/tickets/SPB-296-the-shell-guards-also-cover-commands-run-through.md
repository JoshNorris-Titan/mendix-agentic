---
id: SPB-296
title: The shell guards also cover commands run through the Monitor tool
type: bug
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-296 — The shell guards also cover commands run through the Monitor tool

## Context

Found while building SPB-281 (2026-12-23). hooks.json matches Bash and PowerShell only, so guard-exec, guard-vc, guard-portal and guard-discard don't see a command that Claude runs through Monitor.

## Acceptance criteria

- [x] A command run through the Monitor tool goes through every check a Bash command does (guard-exec, guard-vc, guard-discard, guard-portal, pre-write), with the same answer, or a stricter one where Monitor's time limit makes it unsafe.
- [x] Any other tool that runs a shell command is listed and covered too, or named as a limit.
- [x] Monitor's other uses (watching a file or an address) aren't refused by mistake.
- [x] Tests feed each guard a Monitor call. Released.

## Notes

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. Every hook that runs for Bash runs for Monitor (hooks.json), and refused commands get the same refusal in all six checks. planning/reviews/spb-296-evidence/monitor-tests.txt, plugins/mendix-agentic/test/monitor-shell.test.mjs **Not shown:** Not always the same answer: commits, pushes, pulls, conversions, Portal changes and mx writes that pass in Bash are refused through Monitor, on purpose (its time limit). The criterion needs rewording.
  2. plugins/mendix-agentic/README.md, 'Which tools (SPB-296)': Bash, PowerShell and Monitor are read; other MCP servers' tools, a plugin's own monitor, hooks and commands typed with ! are named as not covered.
  3. Test 'watching a file, a job or an address isn't refused by any check' passes; a read-only loop on a plan passes too. planning/reviews/spb-296-evidence/review-fixes-tests.txt
  4. monitor-shell.test.mjs feeds Monitor calls to guard-exec, guard-vc, guard-discard, guard-portal, pre-write and require-approval; all pass. planning/reviews/spb-296-evidence/review-fixes-tests.txt. Tags mendix-agentic--v3.6.0 and remote branch release both at a6cee84f (git ls-remote).
