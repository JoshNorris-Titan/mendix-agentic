---
id: SPB-125
title: Name private constants with no value before a commit
type: story
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-125 — Name private constants with no value before a commit

## Context

From SPB-050 (planning/reviews/SPB-050-evidence/06, 07, 08, 09): Studio Pro's commit check flags 'private constant values that require a value to be entered' as errors, while mx check and check-all.mjs report 0, so the commit is refused with 'the app has errors' though the error check looked clean. The suite could find these (Settings$PrivateValue slots with no value) and name them before a commit.

## Acceptance criteria

- [ ] Before a commit, the suite names any private constant with no value in the active configuration, with how to fix it
- [ ] Tested on a fixture; the version-control skill says so

## Notes
