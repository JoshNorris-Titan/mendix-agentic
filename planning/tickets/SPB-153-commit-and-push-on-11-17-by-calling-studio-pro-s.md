---
id: SPB-153
title: "Commit and push on 11.17 by calling Studio Pro's connection directly — checks move into the hook"
type: story
status: backlog
priority: P2
epic: 
estimate: M
assignee: josh
labels: [version-control, 11.17]
depends_on: []
requested_by: 
---

# SPB-153 — Commit and push on 11.17 by calling Studio Pro's connection directly — checks move into the hook

## Context

Josh asked (2026-12-11) that on Studio Pro 11.17 Claude commit and push the app by calling the connection's own commit and push (vc_commit, vc_push) instead of going through the suite's version-control script (vc.mjs). Today the handler hook denies those calls outright and vc.mjs makes them after its checks. Pull, combine, switch and new branch have no connection call and stay on vc.mjs.

## Acceptance criteria

- [ ] 

## Notes
