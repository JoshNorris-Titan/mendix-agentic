---
id: SPB-211
title: The flow generator sorts a retrieve along an association path
type: bug
status: cancelled
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-211 — The flow generator sorts a retrieve along an association path

## Context

From SPB-141 review (2026-11-05): a retrieve sorted by AssignmentEntry_Timesheet/Timesheet/StartDate is printed as a plain attribute sort (Main.Timesheet.StartDate) the mirror can't sort by, so it silently returns the wrong order (TT-812 Copy Tasks gives the oldest week). Titan Time keeps a stand-in until fixed.

## Acceptance criteria

- [ ] 

## Notes

Cancelled 2026-11-13: the mirror is retired (SPB-265, Josh approved Gate 1 that day).
