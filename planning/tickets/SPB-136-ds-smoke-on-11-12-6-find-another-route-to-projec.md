---
id: SPB-136
title: ds-smoke on 11.12.6 — find another route to project security or document it as a limit
type: spike
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, authoring]
depends_on: []
requested_by: 
---

# SPB-136 — ds-smoke on 11.12.6 — find another route to project security or document it as a limit

## Context

From SPB-056 round 2 live (2026-12-11): 11.12.6 can't read Security$ProjectSecurity over the connection at all ('Unknown document type'), so ds-smoke.mjs now stops there with exit 2 NOT SUPPORTED. That means no data-security smoke check on an 11.12.6 project. Look for another route (another read, the model service, mx, the .mpr) or record it as a known limit.

## Acceptance criteria

- [ ] Notes record each route tried for reading project security on 11.12.6 (connection, model service, mx, the .mpr) and what it gave
- [ ] Either ds-smoke checks project security on 11.12.6 by a route that works (test and a live run on the throwaway), or `scripts.md` and `tested-limits.md` record it as a limit and say what to check by hand instead

## Notes
