---
id: SPB-122
title: "Planning tools' loose ends from SPB-090, 094, 096 and 100"
type: chore
status: in-progress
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

- [ ] open-app.ps1 exits non-zero for an entry with no mpr
- [ ] The token-name rule refuses Windows reserved names, with a test
- [ ] Old spb-box token files are deleted on studio-box and the laptop
- [ ] The side-by-side test covers open-app.ps1
- [ ] apps.json proof entries made on studio-box use ~/ paths
- [ ] The named timing-flaky tests pass 5 runs in a row under load, or are made deterministic

## Notes
