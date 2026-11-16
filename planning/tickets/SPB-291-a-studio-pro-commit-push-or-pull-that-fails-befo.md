---
id: SPB-291
title: "A Studio Pro commit, push or pull that fails before doing anything uses up Josh's ask"
type: bug
status: in-progress
priority: P1
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, git]
depends_on: []
requested_by: 
---

# SPB-291 — A Studio Pro commit, push or pull that fails before doing anything uses up Josh's ask

## Context

Titan Time 2026-11-16 06:15: Josh said 'commit and push' for TT-834. vc.mjs announced the commit, then sp-merge/sp-commit failed with 'Version Control > Commit not found' (the local app was still running), nothing committed. Because announce() sets acting=true, the exit handler kept the message spent, so the retry was refused ('already had its commit and push') and Josh had to type it again. A step whose Studio Pro half failed with nothing changed (HEAD and the server branch unchanged, no rebase/merge left open) should give the ask back.

## Acceptance criteria

- [ ] 

## Notes
