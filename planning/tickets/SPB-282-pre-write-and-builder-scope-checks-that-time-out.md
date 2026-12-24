---
id: SPB-282
title: Pre-write and builder-scope checks that time out or crash should refuse, not ask
type: bug
status: in-progress
priority: P1
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-282 — Pre-write and builder-scope checks that time out or crash should refuse, not ask

## Context

Found by SPB-280 (2026-12-23). model-preflight.mjs and pre-write.mjs answer ask when a check runs out of time, crashes, or can't prove the checkout current. One stray yes then lets a write through, and the not-proven-current yes counts for the rest of the session (unreachableAllowed).

## Acceptance criteria

- [ ] 

## Notes
