---
id: SPB-140
title: Two starter workspaces both default to reviewPort 8810 and workspace-doctor checks clashes in one workspace only
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, starter, autonomous]
depends_on: []
requested_by: 
---

# SPB-140 — Two starter workspaces both default to reviewPort 8810 and workspace-doctor checks clashes in one workspace only

## Context

From SPB-097 (2026-12-11): setup.mjs (through setup-ids.mjs) gives every new starter workspace reviewPort 8810 unless a neighbour workspace beside it or a token file shows a clash, and workspace-doctor only checks port clashes inside one workspace's settings. Two workspaces not beside each other can both have 8810; that matters when two hands-off runs serve review pages at once.

## Acceptance criteria

- [ ] Decide and record: per-machine review-port allocation (e.g. through the token folder) or a doctor check across known workspaces
- [ ] Two starter workspaces set up on one machine, not beside each other, get different review ports, or the doctor flags the clash; tests for both
- [ ] CHANGELOG says what a project gets

## Notes
