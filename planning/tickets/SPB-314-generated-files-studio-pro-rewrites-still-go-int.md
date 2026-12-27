---
id: SPB-314
title: Generated files Studio Pro rewrites still go into some commits
type: task
status: in-progress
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

- [ ] It is decided for each of the three cases whether the files stay out or stay as they are, and why
- [ ] Where they stay out, a person's own change to such a file is still committed, with a test

## Notes
