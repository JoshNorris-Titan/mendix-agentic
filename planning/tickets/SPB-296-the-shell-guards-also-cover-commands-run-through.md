---
id: SPB-296
title: The shell guards also cover commands run through the Monitor tool
type: bug
status: backlog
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

- [ ] 

## Notes
