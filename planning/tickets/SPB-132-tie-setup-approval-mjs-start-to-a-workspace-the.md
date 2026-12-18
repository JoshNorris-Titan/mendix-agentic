---
id: SPB-132
title: Tie setup-approval.mjs start to a workspace the starter is still setting up
type: story
status: in-progress
priority: P2
epic: 
estimate: S
assignee: josh
labels: [suite, starter, approvals]
depends_on: []
requested_by: 
---

# SPB-132 — Tie setup-approval.mjs start to a workspace the starter is still setting up

## Context

From the 2.28.0 changelog review (2026-12-11): setup-approval.mjs start succeeds in any workspace that has a work/setup.md file and no ticket work yet (approvals.mjs:270-287), opening every model-service write (model.mjs and the scripts built on it, convert.mjs) for 24 hours. Nothing else ties it to a starter setup in progress — e.g. a starter-made workspace that kept its ledger and has no ticket records yet. Tie it to the starter's own state (the ledger showing setup not finished, or a marker scaffold-workspace writes and the final pass removes).

## Acceptance criteria

- [ ] `start` refuses in a workspace whose setup is finished or wasn't made by the starter, with a test for each
- [ ] The starter's resume and final pass still renew it (tests)
- [ ] CHANGELOG says what changed
## Notes
