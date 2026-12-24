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

- [x] A pre-write or builder-scope check that fails, crashes or runs out of time refuses, says nothing was written, and is made again on the next try
- [x] A checkout that can't be proven current waits for a typed yes, for that session and that Studio Pro only, builders included

## Notes

- Evidence: `test/preflight.test.mjs`, `test/hooks.test.mjs`.
- Reviewed by fresh reviewers in three rounds (nothing high; everyday misses and false alarms fixed, rarer ones documented in the README).
- Not tried live: SPB-295.
- Released in 3.5.0 (starter 3.1.1).
