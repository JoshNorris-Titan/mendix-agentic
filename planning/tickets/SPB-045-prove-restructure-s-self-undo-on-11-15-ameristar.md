---
id: SPB-045
title: "Prove restructure's self-undo on 11.15 (Ameristar proof copy)"
type: task
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [authoring, suite]
depends_on: []
requested_by: 
---

# SPB-045 — Prove restructure's self-undo on 11.15 (Ameristar proof copy)

## Context

Found closing SPB-041 (2026-11-18): apply's self-undo (2.15.0) and its refusals were proven on the throwaway (11.12.6) only. scripts.md says 'Not yet run on 11.15'. Run prove-restructure.mjs cases rollback-wrong-replacement, refuse-already-broken and checked-clean on ameristar-proof, one case per Studio Pro session because of SPB-042. Check that check-all's 11.15 error format (Check ID, filters) is read as ERRORS there.

## Acceptance criteria

- [ ] 

## Notes
