---
id: SPB-327
title: A push a server hook refused still reached the bare remote on 11.17.0
type: spike
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-327 — A push a server hook refused still reached the bare remote on 11.17.0

## Context

Seen during SPB-300. A local bare remote's hook refused Studio Pro's push, and the commit was on that remote all the same. What wrote it isn't known. It matters because the suite tells "pushed" from "not pushed" by asking the server.

## Acceptance criteria

- [ ] What wrote it is known, or five more tries didn't show it again
- [ ] If the suite's answer could be wrong, that is fixed or has its own ticket

## Notes
