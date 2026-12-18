---
id: SPB-228
title: Find-Uia checks whether Studio Pro is responding before and after each search
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-228 — Find-Uia checks whether Studio Pro is responding before and after each search

## Context

From SPB-224/225 (2026-12-18). A busy or blocked Studio Pro window gives the managed UI Automation client empty or partial answers (6 of 9 elements after 41 s in SPB-225's probe), not a timeout. SPB-224 added a user32 IsHungAppWindow check to sign-in-box.ps1 only. Putting the same check before and after each Find-Uia search would turn a busy window into the named UiaGaveUpException for every script. UIA3 (SPB-225) stays the route only if a real slow query shows up on a live Studio Pro again.

## Acceptance criteria

- [ ] 

## Notes
