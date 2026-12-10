---
id: SPB-106
title: "Park a hands-off run when unit tests can't run, unless the change has no logic"
type: task
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-106 — Park a hands-off run when unit tests can't run, unless the change has no logic

## Context

From SPB-081 (2026-12-10): a hands-off run on the Ameristar 11.17 proof copy passed Gate 5 with UNIT TESTS NOT RUN (no unit-test password). Josh decided: park the run when unit tests can't run, unless the change has no logic (pages, text only), where Gate 5 may pass with a note.

## Acceptance criteria

- [ ] Gate 5 parks a hands-off run when unit tests can't run (no password, or the test run fails to start) and the change touches logic (microflows, nanoflows, Java actions, rules)
- [ ] A change with no logic still passes Gate 5, with "unit tests not run" and the reason in its record
- [ ] Tests cover both cases; shipped in a suite release with a CHANGELOG note

## Notes
