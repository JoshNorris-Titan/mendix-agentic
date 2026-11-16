---
id: SPB-291
title: "A Studio Pro commit, push or pull that fails before doing anything uses up Josh's ask"
type: bug
status: done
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

- [x] vc.mjs gives Josh's ask back when Studio Pro's commit, push or pull fails with nothing changed (HEAD and the server's branch where they were, no rebase or merge left open, not a clash backed out), and keeps it spent when anything moved.
- [x] A Commit window that closes with no commit keeps the ask spent (it is what Josh pressing Cancel looks like).
- [x] Tests cover the rule (lib/vc-pass.mjs untouched) and each call site; all suite tests green.
- [x] version-control SKILL and CHANGELOG say so; shipped in mendix-agentic 2.3.0 and rolled out to every project.

## Notes

Gate 1 approved 2026-11-16 (planning/reviews/spb-291-292-gate-1.html), shipped with SPB-292.

### Evidence (2026-11-16)

- Release: mendix-agentic 2.3.0, commit 5da01c2 on main, `release` moved to it, tag mendix-agentic--v2.3.0 pushed.
- Tests: 484/484 suite, 8/8 starter (Git Bash), `planning/reviews/spb-291-292-evidence/suite-tests.txt`.
- Reviews, fresh and with no context, two rounds. Round 1: 10 findings. Fixed: a mention or quote could grant; a qualifier in the grant's own sentence was ignored; "stop pushing" and others didn't end the grant; "uncommitted" holds were missed; a Commit window closed with no commit (Josh's Cancel) gave the ask back; push ignored a rebase left open; commit didn't check the server; the branch target was dropped under the grant; transcript entries from another session counted. Round 2: 7 findings. Fixed: "commit as you go, don't push" granted; a regression that refused plain asks like "commit it, it's not urgent"; "stop", "hang on", "not now" didn't hold; "I said: commit as you go" granted; a timeout or open window could give the ask back; the docs now say a polite question grants. Left: vc.mjs's give-back is tested by the rule (`untouched`) plus checks on the source text at each call site, not by running vc.mjs against Studio Pro (it needs a real Studio Pro).
- Rollout, one at a time, all six on 2.3.0 (`rollout.txt`): Titan Time, WebCoQuote, DataConnect, Purchasing working tree only (the last three aren't git repos); Brookfield bf63b1e and Ameristar 4732eb7 committed and pushed.
- The give-back rule: `lib/vc-pass.mjs` `untouched()` (HEAD, and for commit and push the server's branch, where they were; nothing open; no clash; the failure settled, not a timeout or open window). Called from commit, push and pull in vc.mjs; a Commit window closed with no commit keeps the ask spent.
- Close-out (2026-11-16): Josh approved the evidence page. The real-Studio-Pro proof of the give-back is split out to SPB-293 (backlog).
