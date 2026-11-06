---
id: SPB-116
title: "The 'you're behind' message repeats the version before every item"
type: bug
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-116 — The 'you're behind' message repeats the version before every item

## Context

Found proving SPB-101 (2026-11-03). The session-start summary reads 'New: 1.1.0: Projects stay on...; 1.1.0: Upgrading is one step:; 1.1.0: What a project must do:; 1.1.0: and 1 more.' It should name each version once, drop the trailing colon of a bold lead, and not prefix 'and N more' with a version. Its release (mendix-agentic 1.1.1) is also the first real end-to-end proof of the message: Brookfield and Ameristar Orion X are on 1.1.0, so their next session starts after it should announce 1.1.1. Record that as evidence here.

## Acceptance criteria

- [ ] 

## Notes
