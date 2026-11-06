---
id: SPB-204
title: guard-exec follows a link or junction made earlier in the same command
type: bug
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-204 — guard-exec follows a link or junction made earlier in the same command

## Context

From SPB-131 (2026-11-05), documented gap: 'mklink /J j main && echo x > j/a.txt' and 'New-Item -ItemType Junction -Path j -Target main; Set-Content j\a.txt x' pass because only links already on disk are followed. Track link creations within the command.

## Acceptance criteria

- [ ] 

## Notes
