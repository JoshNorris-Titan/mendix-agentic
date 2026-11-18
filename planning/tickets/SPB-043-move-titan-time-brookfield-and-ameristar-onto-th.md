---
id: SPB-043
title: Move Titan Time, Brookfield and Ameristar onto the latest suite
type: chore
status: cancelled
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-043 — Move Titan Time, Brookfield and Ameristar onto the latest suite

## Context

Found closing SPB-014 (2026-11-17). DataConnect and Purchasing moved to 2.13.0 so the suite saves Studio Pro itself on 11.12.2 (that started in 2.9.0, SPB-020). Titan Time, Brookfield and Ameristar Orion X are still on 2.8.1 (installed_plugins.json), so they lack self-save, restructure and the other 2.9-2.13 changes. Titan Time runs 11.12.2, where writes do not save themselves, so it gains the most. Check each project CLAUDE.md for a "Josh saves" line that would override the suite once it is updated.


## Acceptance criteria

- [ ] Titan Time, Brookfield and Ameristar Orion X are on the latest suite release, with `suite` in each mendix-project.json matching
- [ ] No project CLAUDE.md still tells Claude that Josh saves where the suite now saves itself

## Notes

Cancelled 2026-11-17 by Josh: taking a suite release is each project's own responsibility, not a ticket here.
