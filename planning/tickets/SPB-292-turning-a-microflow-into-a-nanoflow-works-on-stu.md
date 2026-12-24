---
id: SPB-292
title: Turning a microflow into a nanoflow works on Studio Pro 11.17
type: bug
status: in-progress
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-292 — Turning a microflow into a nanoflow works on Studio Pro 11.17

## Context

Found by SPB-256's run on 11.17.0 (2026-12-23). On 11.17 the App Explorer names its rows "Expand X X" ("Expand App 'Throwaway' App 'Throwaway'", "Expand MyFirstModule MyFirstModule [1.0.0]"), and convert-ui.ps1 looks for a row starting "App '" or a bare module name, so it stops with "no App Explorer rows" and converts nothing. private-value.ps1 has read those names since 2.23.0. Never tried on 11.17 before (tested-limits.md). 11.18 is likely to need the same (SPB-258).

## Acceptance criteria

- [ ] On 11.17.0, `prove-version.mjs 11.17.0 --parts nanoflows` passes both ways, and its entry in `EXPLAINED` (`prove-version/core.mjs`) is gone.
- [ ] The same part still passes on 11.12.2, 11.12.6 and 11.15.0.
- [ ] A row that only looks like the module or the document is never converted.
- [ ] `tested-limits.md` says what was tried on 11.17. Released.

## Notes
