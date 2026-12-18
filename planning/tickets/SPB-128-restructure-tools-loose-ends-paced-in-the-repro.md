---
id: SPB-128
title: "Restructure tools' loose ends — paced() in the repro and prove scripts, themesource leftovers, held folders"
type: chore
status: in-review
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, planning-tools]
depends_on: []
requested_by: 
---

# SPB-128 — Restructure tools' loose ends — paced() in the repro and prove scripts, themesource leftovers, held folders

## Context

From SPB-098 (2.27.0) and its review (reviewer G): repro-module-hang.mjs and prove-restructure.mjs don't use restructure's paced() and leave themesource/zz* folders behind; themesourceDir('..') still resolves outside the checkout (only the hold refuses it); held folders of kept applies under .claude/state are never cleaned up.

## Acceptance criteria

- [x] repro-module-hang.mjs and prove-restructure.mjs pace module calls through paced() and remove their themesource/zz* folders
- [x] themesourceDir refuses a module name that resolves outside themesource, with a test
- [x] Held folders of applies that were kept are cleaned up (or aged out), with a test

## Notes
- 2026-12-18 (released in mendix-agentic 2.36.0; squash-merged bf18522 so a stray PowerShell cache blob from the branch never reached main): AC1 — prove-restructure.mjs and repro-module-hang.mjs pace all module calls through paced() on one clock and remove only the probe folders they made (planning/tools/probe-themesource.mjs). Live on the 11.12.6 throwaway (`SPB-128-evidence/live/`): prove-restructure ALL PASS (22 cases), holdLeft false; repro --gap 15 and default both no stall, each removed only its own zz042_m/zz042_n, pre-existing zz_* untouched. The prove run used ca093b0's restructure.mjs (before the review fixes), so undoOutcome is proven by unit tests.
- AC2 — themesourceDir refuses a name that wouldn't sit directly inside themesource (.., ., paths, drive-relative, UNC); test; the reviewer probed ~50 names, none escapes.
- AC3 — holds of kept applies age out after 30 days (holdAgedOut recorded; undo says why); never an unfinished, failed-undo, set-aside, undoing/undo-incomplete or recently changed one; odd plan files and broken junctions are skipped; tests in restructure-modules.test.mjs (71/71; new ones fail on the old code). Review: three rounds; known limit (an undo starting in the instant between the sweep's re-read and its remove) documented in scripts.md.
