---
id: SPB-075
title: "11.12.x whole-app sweeps outside Gate 5: use the local build where the app can run"
type: task
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [error-check, 11.12]
depends_on: []
requested_by: 
---

# SPB-075 — 11.12.x whole-app sweeps outside Gate 5: use the local build where the app can run

## Context

Found closing SPB-073 (2026-12-09). Gate 5 no longer sweeps every document on 11.12.x, but the same slow, timeout-prone sweep (Titan Time 11.12.6: 7 batches of 20 timed out at the 30-second limit) is still asked for by the starter's Sitting B final pass and scaffold checks, by view-entities-oql.md after turning on OQL v2, and by the release runbook. Josh scoped these out of SPB-073. Ready when one of them is next hit on 11.12.x and the sweep times out; then decide per step whether a local build and start can stand in.

## Acceptance criteria

- [x] Every place outside Gate 5 that asked for the 11.12.x whole-app sweep is listed with a decision: starter Sitting B3, B4 and final pass; scaffold-model-structure check 7; scaffold-verification check 2; unit-testing-module step 6; turning on OQL v2; the release runbook (step 3, Checks row, runbook-data phase 1)
- [x] The ticket asked for the local build; mx check stands in instead, because on 11.12.x the connection can't run the app and a run needs the autonomous block, which setup and the release runbook don't have (research-notes)
- [x] On 11.12.x those steps run mx-check.mjs; 11.15.x unchanged; other versions use the shape their schema asks for; Gate 5 unchanged
- [x] CLEAN is stated as the saved model only, in docs and the script's NOTE line; on 11.12.2 NOT SAVED holds while a recorded write (project-level included) comes after the last confirmed save, with --saved-confirmed and the sweep as documented ways out
- [x] Proven on file copies of the throwaway (11.12.6): clean 0 errors, CE1613 found, CE0463 found
- [x] Script and hook logic tested (mx-check.test.mjs 10, whole-app-check-docs.test.mjs 2)

## Notes

Evidence (2026-12-21): planning/reviews/SPB-075-evidence/. Commits 4d9ad7fd, 56dcab9f, 313472d2, merged to main. Three no-context reviews: round 1 found a failed save cleared NOT SAVED; round 2 found the OQL v2 (project-level) write never reached the ledger, NOT SAVED with no way out, and a later .mpr time change clearing it; all fixed, and I re-ran the reviewer's probe on the final code (A1/A2/C1/C2/B3 NOT SAVED, A3/B4/A4 CLEAN, D3 no folder created). Full suites on merged main: 1171/0/8 skipped; starter 19/0; tools 66/0. Released in mendix-agentic 2.41.0 / mendix-starter 2.3.7 (527b2b29, 2026-12-21).
