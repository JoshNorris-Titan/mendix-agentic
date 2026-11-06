---
id: SPB-118
title: "A starter unit test can't fail when the migration check is inverted"
type: bug
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-118 — A starter unit test can't fail when the migration check is inverted

## Context

Found by SPB-103's shown-red proof on spb-starter (2026-11-03). With Core.SUB_Migration_HasRun's return inverted ($Found = empty), UT_SUB_Migration_HasRun_TrueAfterMarkApplied still passed (run-unit-tests.mjs --expect-red printed NOT RED). The test sets up with SUB_Migration_MarkApplied, which itself calls HasRun, so the inversion skips the row and the inverted check still answers true. The test comes from the mendix-starter plugin's scaffold, so every new app gets it. Fix in the starter: set up the AppliedMigration row directly, not through MarkApplied, and show it red. Evidence: scratchpad p2-2-broken.txt from the SPB-103 session.

## Acceptance criteria

- [ ] 

## Notes
