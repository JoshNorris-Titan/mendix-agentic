---
id: SPB-141
title: Confirm live that app-run.mjs runs a starter app through run-app.ps1 with the autonomous block
type: task
status: cancelled
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, starter, autonomous]
depends_on: []
requested_by: 
---

# SPB-141 — Confirm live that app-run.mjs runs a starter app through run-app.ps1 with the autonomous block

## Context

From SPB-097 (2026-12-11): a starter workspace now gets the autonomous block from setup.mjs, and with it app-run.mjs runs the app through run-app.ps1 instead of asking Josh to run it. That path was not exercised on a starter workspace in SPB-097's live proof (which covered revive, setup approval and jobs.mjs on the throwaway).

## Acceptance criteria

- [ ] On a starter-made workspace with the `autonomous` block (throwaway made starter-style, or a real new app), `app-run.mjs` starts the app through `run-app.ps1` without asking Josh, and the app answers; output saved
- [ ] Without the block, `app-run.mjs` still hands the run to Josh as before (recorded)

## Notes

Cancelled 2026-12-17: Josh dropped the tickets that only test something already built. The live check described here was not done.
