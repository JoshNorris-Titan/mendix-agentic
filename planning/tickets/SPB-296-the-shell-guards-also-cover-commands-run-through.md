---
id: SPB-296
title: The shell guards also cover commands run through the Monitor tool
type: bug
status: in-progress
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

- [ ] A command run through the Monitor tool goes through every check a Bash command does (guard-exec, guard-vc, guard-discard, guard-portal, pre-write), with the same answer.
- [ ] Any other tool that runs a shell command is listed and covered too, or named as a limit.
- [ ] Monitor's other uses (watching a file or an address) aren't refused by mistake.
- [ ] Tests feed each guard a Monitor call. Released.

## Notes
