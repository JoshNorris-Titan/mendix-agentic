---
id: SPB-169
title: screen-demo — look only on dev blocks saves, not words
type: bug
status: in-progress
priority: P1
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---


# SPB-169 — screen-demo — look only on dev blocks saves, not words

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. On deployed targets the look-only guard only checks click and ok labels against a word list: type, pick and radio are not checked (Mendix on-change actions can save), word forms like Approved or Paid pass, and harmless Close or Cancel are refused.

## Acceptance criteria

- [ ] On a look-only run the client's save and delete requests to the app are refused at the network level and the run fails with LOOK-ONLY naming the action, shown by a fixture test
- [ ] type, pick and radio on a look-only run go through the same guard, shown by a test where an on-change save is refused
- [ ] Close and Cancel are allowed; Approved and Paid style word forms are caught, shown by a unit test of the word check
- [ ] The skill and writing-a-demo.md describe the guard as it now works, with its full word list

## Notes
