---
id: SPB-229
title: "Workspace doctor says the app isn't created yet when a new-app workspace waits for its checkout"
type: story
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-229 — Workspace doctor says the app isn't created yet when a new-app workspace waits for its checkout

## Context

From SPB-221 (2026-12-18). Hubspot POC on the laptop: the starter stopped at step 1 (work/setup.md 'waiting for the checkout'), mendix-project.json has checkout 'main' and mpr '', and there is no main folder. The doctor warns 'main checkout folder is missing', which is true but doesn't say the app was never created. Recognise mpr '' plus no checkout folder and say 'app not created yet; finish the starter (step 2)'.

## Acceptance criteria

- [x] In a new-app workspace (mpr empty or only spaces, no checkout folder, the starter's ledger work/setup.md present) the workspace doctor warns "app not created yet", naming the folder to create the app in and saying /new-mendix-project resumes from its ledger.
- [x] Without the ledger, or with a named mpr, the doctor still says "checkout ... is missing".
- [x] scripts.md describes the new warning and its conditions.
- [x] The plugin's tests pass with the change.

## Notes

**Close-out (2026-12-18)**

- Criterion 1: `planning/reviews/SPB-229-evidence/doctor-new-app-round3.txt` (with work/setup.md: WARN "app not created yet ... it resumes from its ledger (work/setup.md)") and `doctor-new-app-round2.txt` (mpr "   " gives the same warning). `doctor-new-app.txt` shows base main said only "checkout ... is missing".
- Criterion 2: `doctor-new-app-round3.txt`, first case: mpr "", no main folder, no work/setup.md gives "checkout ... is missing". Test "workspace doctor: no checkout folder and mpr empty says the app isn't created yet; a named mpr still says missing" passes in `full-suite-round2.txt`.
- Criterion 3: commit 684d94a6 changes `plugins/mendix-agentic/skills/studio-pro-authoring/reference/scripts.md` (empty or only spaces, the ledger condition).
- Criterion 4: `full-suite-round2.txt`: `node --test plugins/mendix-agentic/test/*.test.mjs` at 03fa169, 1031 pass, 0 fail, 6 skipped. `touched-tests-round3.txt`: touched tests at 684d94a, 114/114.
- Commits: 4faaf4c4, 48d2ef9d (review round 1), 684d94a6 (review round 2, shared with SPB-234). Merged to main as 051779dc (with SPB-234).
- Review: 3 rounds in all (first review plus 2 fix rounds). Round 1 found the warning told Josh to finish the starter "from step 2" when step 1 still had work, and an mpr of only spaces was not treated as empty; fixed. Round 2 required the starter's ledger before saying "app not created yet"; fixed.
- Known limits: none written down. The full suite was run at the round 1 fix (03fa169); round 2 ran the touched tests only.
