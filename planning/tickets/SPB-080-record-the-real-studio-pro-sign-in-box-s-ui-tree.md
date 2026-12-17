---
id: SPB-080
title: "Record the real Studio Pro sign-in box's UI tree for the pre-commit check"
type: task
status: cancelled
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-080 — Record the real Studio Pro sign-in box's UI tree for the pre-commit check

## Context

From SPB-074 (2026-12-09): the read-only check (lib/sign-in-box.mjs) matches a 'Sign In' title or 'username and password ... version control' text, proven only on stand-in windows; the real box can't be re-shown because the sign-in is saved per Windows user. Next time it appears (a fresh Windows user), run node lib/sign-in-box.mjs <mpr> --tree, add the tree as a test fixture and adjust the match if needed.

## Acceptance criteria

- [ ] 

## Notes

Cancelled 2026-12-17: Josh dropped the experiment tickets. The question here was not answered.
