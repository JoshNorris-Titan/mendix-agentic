---
id: SPB-221
title: mxcli CONV013 flags every REST and Java call on 11.12.2
type: bug
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-221 — mxcli CONV013 flags every REST and Java call on 11.12.2

## Context

From SPB-181 (2026-11-05): CONV013 stays on a call after its error handling is set to custom or custom-without-rollback (saved, described by mxcli itself). Record it in lint-toolkit's known misreads or replace the rule.

## Acceptance criteria

- [ ] 

## Notes

SPB-238 (2026-11-06): DataConnect (11.12.2) has the same pattern, 89 CONV013 findings, all accepted in its starting lint register as existing; a fix here would let those rows go.
