---
id: SPB-039
title: "Delete the leftover checkoutWrites block from five projects' settings"
type: chore
status: backlog
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, rollout]
depends_on: []
requested_by: 
---

# SPB-039 — Delete the leftover checkoutWrites block from five projects' settings

## Context

Found closing SPB-038 (suite 2.12.0 removed checkoutWrites.allowedPaths; the suite now ignores the block). Titan Time, WebCoQuote, Ameristar Orion X, DataConnect and Purchasing still carry it in .claude/mendix-project.json. Harmless; delete it when next touching each project's settings. WebCoQuote's tooling is never committed, so its edit stays local.

## Acceptance criteria

- [ ] 

## Notes
