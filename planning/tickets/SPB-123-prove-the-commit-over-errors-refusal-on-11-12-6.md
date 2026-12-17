---
id: SPB-123
title: Prove the commit-over-errors refusal on 11.12.6 and through vc.mjs end to end
type: task
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, 11.12, needs-josh]
depends_on: []
requested_by: 
---

# SPB-123 — Prove the commit-over-errors refusal on 11.12.6 and through vc.mjs end to end

## Context

Split from SPB-050 (2.27.0): the refusal was proven live on 11.15 through sp-merge.ps1 only (planning/reviews/SPB-050-evidence/03, 04, 09). Not run: the throwaway (11.12.6) with a deliberate model error, and vc.mjs commit / pull end to end, which needs Josh's real guard pass (the session's attempt to give itself one was refused by the permission check, rightly). Use a proof copy with errors, never a real checkout.

## Acceptance criteria

- [ ] On the throwaway with a deliberate error, `vc.mjs commit` refuses with 'ERRORS: the app has errors' and nothing is committed (git log before/after in Notes)
- [ ] With Josh's real pass, `vc.mjs commit` and `vc.mjs pull` over local changes refuse the same way on a proof copy with errors
- [ ] The Warning is left closed in Studio Pro after each

## Notes

Cancelled 2026-12-17: Josh dropped the tickets that only test something already built. The live check described here was not done.
