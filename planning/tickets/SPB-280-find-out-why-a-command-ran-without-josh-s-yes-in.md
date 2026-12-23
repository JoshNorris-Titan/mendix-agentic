---
id: SPB-280
title: "Find out why a command ran without Josh's yes in the permission box"
type: spike
status: backlog
priority: P1
epic: SPB-263
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-280 — Find out why a command ran without Josh's yes in the permission box

## Context

On 2026-12-23 a hook answered 'ask' for a restore and Claude Code 2.1.357 ran it four seconds later; Josh had pressed nothing (SPB-279). Other guards in the suite still answer 'ask' (git, model writes), so the same fault could let those through. Suspects: the Workflow app's PermissionRequest hook in every session, something pressing keys in the session (its mode changed twice and an allow rule for cd was saved in the same minutes), or a fault in Claude Code. Six fresh sessions showed the box as they should.

## Acceptance criteria

- [ ] 

## Notes
