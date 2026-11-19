---
id: SPB-055
title: Prove task queue and scheduled event work on Studio Pro 11.12.2
type: story
status: in-review
priority: P2
epic: 
estimate: M
assignee: josh
labels: [authoring, suite]
depends_on: []
requested_by: 
---

# SPB-055 — Prove task queue and scheduled event work on Studio Pro 11.12.2

## Context

2.18.0 (SPB-051, task queues) and 2.19.0 (SPB-052, scheduled events) were proven with mx check on 11.12.6 and 11.15.0 only. Titan Time, WebCoQuote, DataConnect and Purchasing run 11.12.2, so on those four the new jobs.mjs commands and restructure.mjs's queue/event handling are unproven. Josh asked (2026-11-19) to include 11.12.2.

## Acceptance criteria

- [x] The SPB-051 and SPB-052 proof scripts (`prove-queues`, `prove-queue-commands`, `prove-mf-build-queue`, `prove-events`, `prove-event-commands`) run on `tt-proof` (11.12.2) and every step passes `mx check`; evidence saved under `planning/reviews/spb-051-evidence/` and `spb-052-evidence/` as `*-tt-proof.json`, plus `schema-11.12.2.txt`
- [x] Anything that fails on 11.12.2 is fixed in the suite in this ticket (Josh: fix everything here, no refuse-and-ticket), and the five proofs re-run clean on 11.12.2, 11.12.6 and 11.15.0
- [x] Docs say 11.12.2 where they now say "11.12.6 and 11.15.0" for queues and events (`autonomous/reference/tools.md`, `studio-pro-authoring/reference/scripts.md`, research notes regenerated)
- [x] Released as a patch (or minor if code changed) with a CHANGELOG entry naming the four 11.12.2 projects, `release` branch moved to the tag

## Notes

Gate 1 approved 2026-11-19 (`planning/reviews/spb-055-gate-1.html`): Josh closes WebCoQuote himself and says so; fix everything that fails on 11.12.2 in this ticket.

Evidence (2026-11-19, tt-proof 11.12.2, module `ZZ_SaveTest`):
- Criterion 1: `prove-queues` 10/10 ok, `prove-queue-commands` 15/15 PASS, `prove-events` 19/19 ok, `prove-event-commands`
  21 PASS "ALL PASS", every step `The app contains: 0 errors.`; `prove-mf-build-queue` PASS with and without a retry
  after the fix (below). Files: `spb-051-evidence/{queues-spike,queue-commands,mf-build-queue,mf-build-queue-no-retry}-tt-proof.json`,
  `spb-052-evidence/{events-spike,event-commands}-tt-proof.json`, `schema-11.12.2.txt` in both (queue and event schemas
  identical to 11.12.6, compared type by type).
- Criterion 2, the one failure: `prove-mf-build-queue` crashed. `ped_create_document` answered
  `Creating documents failed (1 of 1): ... {"/returnType":"Expected an object, got string"}` with isError false.
  `mf-build.mjs` sent 11.15's string `"Void"`; 11.12.2 and 11.12.6 want `{type: "Void"}` (schema and tested-limits'
  11.12.6 row). Fixed: `mf-build.mjs --version` / workspace `studioProVersion` picks the shape; test
  `test/mf-build.test.mjs` (fails on the old script: 1 fail, passes on the new: 2 pass). Next, `mx check` said
  `CE0008 No action defined`: traced step by step, the create moved the `.mpr` time, the update didn't, the model
  service showed the action; `save-app.ps1` saved (exit 0) and `mx check` went to 0 errors. The proof now saves like
  the after-write note when `writesSaveThemselves(version) !== true`, and treats a failed-text reply as a failure.
  `prove-mf-build-queue` re-run, both variants PASS 0 errors on tt-proof (11.12.2), throwaway (11.12.6, first time
  mf-build was proven there) and ameristar-proof (11.15.0, module Main). `jobs.mjs`/`restructure.mjs` were not
  changed, so their 11.12.6 and 11.15.0 runs from SPB-051/052 stand.
- Criterion 3: `autonomous/reference/tools.md`, `studio-pro-authoring/reference/scripts.md`, `microflows.md`,
  `tested-limits.md` (new SPB-055 section), `hooks/lib.mjs` comment, `planning/research-notes.md` + html regenerated.
- Plugin tests: 582 pass, 0 fail.
- Housekeeping: 11.12.2's MCP port put back to 7787 (WebCoQuote's) after the run; proof Studio Pros stopped (all
  work saved and checked); Josh's own Titan Time Studio Pro left alone.
- Fresh-context review (no session context), 3 findings, all fixed before release: (1) release lock not taken, so
  the bump could be auto-pushed with no tag (lock taken, released by the README steps); (2) a settings file that
  won't parse silently built 11.15's shape (now a stderr NOTE naming the problem); (3) a bare `--version` was
  ignored (now refused, exit 2). Tests for 2 and 3; 583 pass, 0 fail.
- Criterion 4: released 2.20.0 (commit d3205c1, tag `mendix-agentic--v2.20.0`); `git ls-remote origin
  refs/heads/release` = d3205c12dade55572451f57bcfe00cd1cc0fee37 = the tag's commit. Lock ended.
