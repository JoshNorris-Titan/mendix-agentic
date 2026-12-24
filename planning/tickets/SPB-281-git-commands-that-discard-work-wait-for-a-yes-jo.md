---
id: SPB-281
title: Git commands that discard work wait for a yes Josh types
type: story
status: in-progress
priority: P1
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-281 — Git commands that discard work wait for a yes Josh types

## Context

Found by SPB-280 (its investigation, 2026-12-23). The git ask rules (lib/git-ask.mjs) for reset, checkout, restore, clean, stash and switch use the permission box, which one stray Enter or click can answer. Uncommitted model work for a whole ticket could be lost. Reuse the typed yes from 3.3.1. A plain refusal was dropped before because Josh must be able to approve a switch.

## Acceptance criteria

- [ ] 

## Notes
