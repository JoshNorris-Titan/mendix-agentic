---
id: SPB-195
title: "A way to add the checkout's .git/info/exclude entries now that the shell can't write there"
type: chore
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-195 — A way to add the checkout's .git/info/exclude entries now that the shell can't write there

## Context

From SPB-131 (2026-11-05): the lint toolkit tells projects to add /.claude/ to the checkout's .git/info/exclude; guard-exec refuses shell writes inside the checkout. Josh does it by hand, or the suite grows a helper (e.g. a doctor fix).

## Acceptance criteria

- [ ] 

## Notes
