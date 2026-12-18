---
id: SPB-140
title: Two starter workspaces both default to reviewPort 8810 and workspace-doctor checks clashes in one workspace only
type: bug
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, starter, autonomous]
depends_on: []
requested_by: 
---

# SPB-140 — Two starter workspaces both default to reviewPort 8810 and workspace-doctor checks clashes in one workspace only

## Context

From SPB-097 (2026-12-11): setup.mjs (through setup-ids.mjs) gives every new starter workspace reviewPort 8810 unless a neighbour workspace beside it or a token file shows a clash, and workspace-doctor only checks port clashes inside one workspace's settings. Two workspaces not beside each other can both have 8810; that matters when two hands-off runs serve review pages at once.

## Acceptance criteria

- [x] Decide and record: per-machine review-port allocation (e.g. through the token folder) or a doctor check across known workspaces
- [x] Two starter workspaces set up on one machine, not beside each other, get different review ports, or the doctor flags the clash; tests for both
- [x] CHANGELOG says what a project gets

## Notes
- 2026-12-17 (merged adf1c99, released in 2.35.0): AC1 — both: a per-machine workspace list plus a doctor check across known workspaces; recorded in docs/starter-decisions.md with what was rejected.
- AC2 — `test/setup-ids.test.mjs` "two workspaces on one machine, not beside each other, get different review ports" (8810/8811) and "six setups at once … six different review ports"; `test/preflight.test.mjs` doctor clash test. Evidence: `SPB-140-evidence/old-code-fails.txt`, `new-code-passes.txt`, `two-workspaces-apart.txt`, `review-fix-*.txt`, `review2-fix-A-lock.txt` (stale-lock race 0 overlaps in 3 runs; orchestrator re-ran it: 0, 0, 0).
- AC3 — 2.35.0 CHANGELOG "Review ports stay apart across a machine" says what a project gets and must do.
- Review: three rounds (path spellings, concurrent setups, BOM entries, tests reading the real list, stale-lock takeover, release of another's lock); all fixed. Follow-ups: SPB-195, SPB-196, SPB-197.
