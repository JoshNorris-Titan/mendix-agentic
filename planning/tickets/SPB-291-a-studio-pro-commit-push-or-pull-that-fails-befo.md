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

- [ ] vc.mjs gives Josh's ask back when Studio Pro's commit, push or pull fails with nothing changed (HEAD and the server's branch where they were, no rebase or merge left open, not a clash backed out), and keeps it spent when anything moved.
- [ ] A Commit window that closes with no commit keeps the ask spent (it is what Josh pressing Cancel looks like).
- [ ] Tests cover the rule (lib/vc-pass.mjs untouched) and each call site; all suite tests green.
- [ ] version-control SKILL and CHANGELOG say so; shipped in mendix-agentic 2.3.0 and rolled out to every project.

## Notes

Gate 1 approved 2026-11-16 (planning/reviews/spb-291-292-gate-1.html), shipped with SPB-292.
