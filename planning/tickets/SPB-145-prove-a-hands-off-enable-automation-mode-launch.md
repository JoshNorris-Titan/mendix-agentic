---
id: SPB-145
title: Prove a hands-off (--enable-automation-mode) launch, session start and revive beside another Studio Pro on 11.12.6 and 11.15.0
type: task
status: cancelled
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, launch]
depends_on: []
requested_by: 
---

# SPB-145 — Prove a hands-off (--enable-automation-mode) launch, session start and revive beside another Studio Pro on 11.12.6 and 11.15.0

## Context

From SPB-093 (2026-12-11): every side-by-side proof launch on 11.12.6 and 11.15.0 went through /open-studio-pro with no arguments; the hands-off open-app.ps1 (with --enable-automation-mode), the session-start launch, a revive.mjs reopen and the shared-model-token refusal follow the same switch but were tested with fakes only.

## Acceptance criteria

- [ ] Each of the four paths run live beside another Studio Pro of the version on 11.12.6 and 11.15.0, evidence saved
## Notes

Cancelled 2026-12-17: Josh dropped the tickets that only test something already built. The live check described here was not done.
