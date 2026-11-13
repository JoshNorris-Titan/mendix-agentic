---
id: SPB-237
title: "Starter's mirror check and Gate 6 read the 1.20.0 reference and test results"
type: chore
status: cancelled
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-237 — Starter's mirror check and Gate 6 read the 1.20.0 reference and test results

## Context

From the 1.20.0 release review (2026-11-06): mendix-starter scaffold-mirror/SKILL.md:119 check 6 says 'npm test reports every test passed (580 on 11.15.0)' - with the suite's tests many read NOT RUN on a new app, so ask for no failures with NOT RUN allowed (a starter release). gate-6-verify/SKILL.md:29-34's FAIL exception should say --update-reference may exit 1 with pages left out and --reference may exit 3 (PENDING), naming left-out pages.

## Acceptance criteria

- [ ] 

## Notes

Cancelled 2026-11-13: the mirror is retired (SPB-265, Josh approved Gate 1 that day).
