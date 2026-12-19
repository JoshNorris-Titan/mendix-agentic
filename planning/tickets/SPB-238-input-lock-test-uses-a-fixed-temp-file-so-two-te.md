---
id: SPB-238
title: input-lock test uses a fixed temp file, so two test runs collide
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [tests]
depends_on: []
requested_by: 
---

# SPB-238 — input-lock test uses a fixed temp file, so two test runs collide

## Context

input-lock.test.mjs test 'revive's close step doubles every quote' writes %TEMP%\mx-q-probe.txt, a fixed name. Two test runs on one machine at once collide and one fails with ENOENT. Seen in SPB-236's load run r1-load1 (planning/reviews/SPB-236-evidence/).

## Acceptance criteria

- [ ] 

## Notes
