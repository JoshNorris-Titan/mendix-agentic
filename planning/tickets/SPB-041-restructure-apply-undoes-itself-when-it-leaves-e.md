---
id: SPB-041
title: restructure apply undoes itself when it leaves errors
type: task
status: done
priority: P2
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-041 — restructure apply undoes itself when it leaves errors

## Context

Follow-up to SPB-037 (2026-11-17). Today restructure.mjs apply stops with exit 1 when a reference to a gone name is left, and prints the documents to error-check; the session must run undo itself. SPB-037 asked that the helper end only on a clean error check and roll back by itself otherwise. Josh released 2.13.0 without it.

## Acceptance criteria

- [x] restructure.mjs apply runs the error check on every changed document and, if any is not clean or a reference to a gone name is left, runs undo itself and reports what was left.
- [x] Proven on the throwaway with a case built to leave an error: the app ends as before, the run exits non-zero.
- [x] Shipped as a mendix-agentic release.

## Notes

- 2026-11-17 (from SPB-040, 2.14.0): the connection can't check a snippet (11.12.6) or the app settings. `apply` now sets `P.mxCheck` and prints an `mx check` line for those. A self-undo has to count that `mx check` result too, not just the `check-all.mjs` documents. On 11.15, Studio Pro can stall on a model save (SPB-042), so the undo itself may need the close-discard-reopen recovery.

Gate 1 (2026-11-17), `planning/reviews/spb-041-gate-1.html`: approved.
1. Error check gives no straight answer (stale, unknown, no connection, mx check didn't run): **keep the change and flag it** (exit 3), don't undo.
2. A touched document already has errors before the change: **refuse up front**, nothing changed. (The whole-app `mx check` is compared against a baseline taken before apply instead, since any unrelated error in the app would otherwise block every restructure.)
3. Menu: rely on the leftover-reference scan; no extra whole-app check for navigation.

### Plan
- `applyChecked(m, P, mprDir, save, { check, mx })` in `restructure.mjs`: pre-check the touched documents (refuse on errors), mx baseline when a snippet or the app settings are involved, `applyPlan`, then undo by itself on a thrown apply, a leftover reference, a document with errors, or a new mx error; keep and flag when a check can't answer. `P.outcome`: clean / kept-unconfirmed / rolled-back / undo-incomplete. CLI exits 0 / 3 / 1 / 4 (2 refused or usage).
- CLI's checks: `check-all.mjs` in the workspace, `cfg.mx check`.
- Tests with a fake model and fake checks; a rollback case in `prove-restructure.mjs` run on the throwaway; docs; release.

### Evidence (2026-11-18)
- **Criterion 1:** `applyChecked` in `restructure.mjs` (the CLI's `apply`): it pre-checks, applies, then reads back, runs `check-all.mjs` and, for snippets and app settings, `mx check` against its before-run. On anything found it undoes itself and prints `why`. Tests: `test/restructure-apply.test.mjs`, 15 cases (clean, errors after → rolled back with every unit as before, already broken → refused, can't answer → kept and flagged, leftover → rolled back, partway failure → rolled back, failed undo → undo-incomplete, mx new vs old, review fixes).
- **Criterion 2:** `node planning/tools/prove-restructure.mjs throwaway --evidence spb-041-evidence <case>` on 11.12.6. `rollback-wrong-replacement`: PASS twice (before and after the review fixes): outcome rolled-back, exit 1, the error named ("The selected microflow 'ZZ_RA.EN_NotAFlow' no longer exists"), every touched unit identical to before, nothing extra. `refuse-already-broken`: PASS. `checked-clean`: PASS (exit 0). Files: `planning/reviews/spb-041-evidence/throwaway-*.json`. The first run failed because `check-all.mjs` read 11.12.6's error listing (no Check ID) as UNKNOWN; fixed in check-all with a test (`throwaway-rollback-wrong-replacement-before-check-all-fix.json`).
- **Criterion 3:** mendix-agentic 2.15.0, commit e84164b, tag `mendix-agentic--v2.15.0` pushed; 554 tests pass; CHANGELOG, `scripts.md`, `tested-limits.md`, `tools.md`, research notes regenerated.
- **Review** (fresh subagent, no context): 6 findings, all fixed with tests. (1) re-applying a plan file used before skipped undo steps → refused now; (2) STOP and first-write refusals reported as rollback → refusals, exit 2; (3) a check-all timeout dropped its printed errors → counted (`readCheckAll`); (4) menu edits unchecked silently → `why` says the read-back covers it; (5) mx comparison saw a renamed document's old error as new → names followed, counts compared (`newMxErrors`); (6) a check throwing after the change exited 2 → kept-unconfirmed.
- Studio Pro hung on a model-service module create or delete in every proof session (noted in SPB-042); recovered by close and reopen each time.
- Not run: 11.15 (Ameristar copy). Not required by the criteria.
