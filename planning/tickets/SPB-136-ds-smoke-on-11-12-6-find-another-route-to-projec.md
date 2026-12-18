---
id: SPB-136
title: ds-smoke on 11.12.6 — find another route to project security or document it as a limit
type: spike
status: in-review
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

- [x] Notes record each route tried for reading project security on 11.12.6 (connection, model service, mx, the .mpr) and what it gave
- [x] Either ds-smoke checks project security on 11.12.6 by a route that works (test and a live run on the throwaway), or `scripts.md` and `tested-limits.md` record it as a limit and say what to check by hand instead

## Notes
- 2026-12-18 (wave 3, throwaway on 11.12.6, studio-box-2), routes tried for project security: **connection** (7796) `ped_read_document` answers `Unknown document type 'Security$ProjectSecurity'` with no path, `/userRoles` or a name; none of the 17 tools reads it (`SPB-136-evidence/route1-connection.txt`). **Model service** (8797) `GET /model/units?documentType=Security$ProjectSecurity` then the unit: both user roles, ~1 s, live model incl. unsaved edits. **mx** 11.12.6 `dump-mpr --unit-type Security$ProjectSecurity` works open or closed, 27-35 s, file only (`route3-mx.txt`, passwords left out); `export-security-overview` refuses below Production security. **Checkout on disk** (`mprcontents`, the one ProjectSecurity unit): <1 s, last save (`routes2-4-model-service-and-disk.txt`).
- 2026-12-18 (wave 3): merged 9c83a25 (d340e25, review fix 1e9bd52). When the connection answers 'Unknown document type', ds-smoke reads user roles from the model service (`--model-app`, 10 s a request), else the checkout's ProjectSecurity unit (`--checkout`, labelled the last save); NOT SUPPORTED exit 2 only when both fail, naming why. After review: roles whose modules the connection's app doesn't have -> WRONG APP exit 2; a flow role no user role holds -> FLAG; UNKNOWN -> CHECK; the fallback says why the model service wasn't used; bare value options -> USAGE; error messages carry no reply text; a bad unit names its file. Test in mf-build.test.mjs (24/24). Live on the throwaway: cross-module DS_ZZ136_Cross FLAGged identically by both routes (`SPB-136-evidence/ds-smoke-live.txt`). scripts.md and tested-limits.md updated. Reviewer's probes re-run on the fix: the wrong-app false OK now exits 2; no password text in any result or error.
