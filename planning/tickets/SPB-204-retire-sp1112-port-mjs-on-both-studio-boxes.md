---
id: SPB-204
title: Retire sp1112-port.mjs on both studio boxes
type: chore
status: backlog
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-204 — Retire sp1112-port.mjs on both studio boxes

## Context

From SPB-144 (2026-12-17). The sign-in opener no longer uses C:\Users\josh52\sp1112-port.mjs; it runs the installed suite's launcher and switches MCP on itself. Remove it from both boxes once each box's opener has been installed from planning/tools/studio-box/install.ps1 and has opened Titan Time at a sign-in.

## Acceptance criteria

- [ ] No task or script on either box refers to sp1112-port.mjs (searched)
- [ ] The file is gone from both boxes
- [ ] 

## Notes
