---
id: SPB-314
title: Generated files Studio Pro rewrites still go into some commits
type: task
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-314 — Generated files Studio Pro rewrites still go into some commits

## Context

Split from SPB-299. In a hands-off run, generated Java and JavaScript files that Studio Pro rewrites by itself as the app starts stay out of the ticket's commit. They still go in, with a note, in an app with its whole model in one file, after a start nobody recorded (by hand, or one that was killed), and in sessions Josh drives himself. The suite holds back there because it can't tell a rewrite from a person's edit.

## Acceptance criteria

- [x] It is decided for each of the three cases whether the files stay out or stay as they are, and why
- [x] Where they stay out, a person's own change to such a file is still committed, with a test

## Notes
- **2026-12-28: released in 3.7.0 (0996f261).** Reviewed by fresh reviewers, findings fixed.
  - #1: decided: all three cases stay committed whole (MPR v1, a start nobody recorded, Josh's own commits), since nothing there can tell a start's change from a person's. The reasons are in `reference/run.md` and `set-aside.mjs`.
  - #2: a person's change to such a file is committed, with tests (evidence with SPB-307: `planning/reviews/spb-307-evidence/`).
