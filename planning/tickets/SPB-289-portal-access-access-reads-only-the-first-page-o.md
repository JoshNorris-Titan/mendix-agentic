---
id: SPB-289
title: portal-access access reads only the first page of permissions
type: bug
status: in-progress
priority: P3
epic: SPB-263
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-289 — portal-access access reads only the first page of permissions

## Context

On an environment with more people than one page holds, access can miss Josh's own row and show his rights as unknown.

## Acceptance criteria

- [x] access, people and the reads of team, rights and roles go over every page
- [x] A list that may not be whole says so

## Notes

- Evidence: `test/portal.test.mjs`; on real Titan Time, `access` gives Josh's rights on all three environments and an 8-person list shows no false warning.
- Two reviews, nothing high, findings fixed.
- Released in 3.5.0 (starter 3.1.1).
