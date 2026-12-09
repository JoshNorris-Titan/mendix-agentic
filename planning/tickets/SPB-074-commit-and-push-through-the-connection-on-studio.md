---
id: SPB-074
title: Commit and push through the connection on Studio Pro 11.15 — the sign-in box
type: spike
status: backlog
priority: P3
epic: SPB-066
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-074 — Commit and push through the connection on Studio Pro 11.15 — the sign-in box

## Context

SPB-069 found that on 11.15 the connection's own commit asks for version-control credentials in a sign-in box inside Studio Pro, even for a local bare remote, and waits there. The connection gives up after 30 s; the commit lands only once the box is answered, and a second attempt queues behind it. So 11.15 keeps Studio Pro's Commit window (sp-merge.ps1, sp-commit.ps1) and the connection route starts at 11.17. Trigger to pick this up: a project on 11.15 wants commits without the window. Question: does the box appear on a real team server with saved credentials, and can the suite detect it before committing?

## Acceptance criteria

- [ ] 

## Notes
