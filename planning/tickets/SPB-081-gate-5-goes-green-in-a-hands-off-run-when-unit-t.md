---
id: SPB-081
title: "Gate 5 goes green in a hands-off run when unit tests can't run (NO-PASSWORD)"
type: spike
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-081 — Gate 5 goes green in a hands-off run when unit tests can't run (NO-PASSWORD)

## Context

From SPB-076 (2026-12-09): run AOX-1176 on the 11.17 Ameristar proof copy recorded Gate 5 green with UNIT TESTS NOT RUN because the workspace had no unit-test password. Decide whether that should park the run or stay allowed for changes with no logic.

## Acceptance criteria

- [x] Josh decides whether Gate 5 may pass when unit tests can't run
- [x] The change is filed as its own ticket

## Notes

2026-12-10, Josh agreed with the recommendation: park the run when unit tests can't run, unless the change has no logic (pages, text only), where Gate 5 may pass with a note. Filed as SPB-106.
Close-out: Josh's decision in chat on 2026-12-10 is the evidence; finish.js review found nothing to cancel or defer and no decision records.
