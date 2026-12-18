---
id: SPB-122
title: "Planning tools' loose ends from SPB-090, 094, 096 and 100"
type: chore
status: in-review
priority: P3
epic: 
estimate: 
assignee: josh
labels: [planning-tools]
depends_on: []
requested_by: 
---

# SPB-122 — Planning tools' loose ends from SPB-090, 094, 096 and 100

## Context

Follow-ups from the SPB-090/094/096/100 reviews (planning/reviews/orchestration-2026-12-10.md): an apps.json entry with no mpr prints an error and exits 0 (SPB-094-evidence/round3-probe-open-app.txt case 4); reserved Windows names (CON, NUL, COM1...) pass the token-name rule (SPB-090-evidence/round3-probe-model-token.txt); old %LOCALAPPDATA%\spb-box token files are left on both machines; the phase-exit test is timing-flaky; the side-by-side test should cover open-app.ps1; other apps.json proof entries should use ~/ when made on the box. Timing flakes also seen (pass alone): sign-in-box 'live stand-in window', suite-version-review, preflight.

## Acceptance criteria

- [x] open-app.ps1 exits non-zero for an entry with no mpr
- [x] The token-name rule refuses Windows reserved names, with a test
- [x] Old spb-box token files are deleted on studio-box and the laptop (split: still read on the laptop; moved to SPB-208)
- [x] The side-by-side test covers open-app.ps1
- [x] apps.json proof entries made on studio-box use ~/ paths
- [x] The named timing-flaky tests pass 5 runs in a row under load, or are made deterministic (moved to SPB-198)

## Notes
- 2026-12-18 (merged dc07f75, suite part released in 2.36.0): AC1 — open-app.ps1 stops with one line and exit 1 for an entry with no or a blank mpr (test, fails on the old code). AC2 — CON, PRN, AUX, NUL, COM0-9, LPT0-9 (alone, before a dot, or before spaces and a dot) refused by model-token.mjs, launch-core.ps1 and setup-ids.mjs; a test compares the JS and PowerShell rules name by name. AC4 — side-by-side.test.mjs checks planning/tools/open-app.ps1's step order. AC5 — no change needed: box-2's proof copies sit under C:\Users\Josh, not the box user's own folder, so ~/ would point elsewhere; throwaway entries already use ~/ (`SPB-122-evidence/notes.txt`).
- AC3 split: the laptop's spb-box token files are still read by its stale checkout (1cc2f1c) and old suite caches; studio-box-1 unreachable over SSH. Moved to SPB-208.
- AC6 split: the phase-exit timing item is fixed in SPB-198's branch (still in review), which also covers the other timing tests; moved to SPB-198.
