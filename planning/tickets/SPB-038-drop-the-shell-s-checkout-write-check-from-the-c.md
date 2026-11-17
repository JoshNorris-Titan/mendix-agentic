---
id: SPB-038
title: "Drop the shell's checkout-write check from the command guard"
type: chore
status: in-progress
priority: P1
epic: 
estimate: 
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-038 — Drop the shell's checkout-write check from the command guard

## Context

Josh, 2026-11-17: the guard's third rule (the shell writes nothing into a Mendix checkout) isn't protecting him from anything he's worried about and has become a blocker on things he wants to do. Remove it entirely. The mxcli-only-reads and mx-only-looks rules stay.

## Acceptance criteria

- [ ] 

## Notes
