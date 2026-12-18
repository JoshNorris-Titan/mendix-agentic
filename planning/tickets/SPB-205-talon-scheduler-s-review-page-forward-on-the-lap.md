---
id: SPB-205
title: "Talon Scheduler's review page forward on the laptop still points at 8810"
type: chore
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-205 — Talon Scheduler's review page forward on the laptop still points at 8810

## Context

From SPB-148 (2026-12-17). Talon Scheduler's review port moved from 8810 to 8812 (Talon commit 2f990f5) so it no longer collides with Ameristar Orion X. The laptop forwards Talon's review pages as localhost:18810 (studio-box-1) and 28810 (studio-box-2) to the boxes' 8810, which is now Ameristar's port. Where the forwards are set wasn't found from studio-box-2.

## Acceptance criteria

- [ ] The laptop's forwards for Talon's review page point at port 8812 on both boxes (the setting found and changed)
- [ ] CLAUDE.md's Talon paragraph names the new forward
- [ ] 

## Notes
