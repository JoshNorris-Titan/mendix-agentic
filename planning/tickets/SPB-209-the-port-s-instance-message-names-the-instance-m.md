---
id: SPB-209
title: "The port's --instance message names the instance marker, not the app"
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

# SPB-209 — The port's --instance message names the instance marker, not the app

## Context

From SPB-151 (2026-11-05): the port says to pass the app name (cfg.instance) but the client compares against the instance marker; on tt-proof the server serves 'main', so --instance "Titan Time proof" is refused.

## Acceptance criteria

- [ ] 

## Notes
