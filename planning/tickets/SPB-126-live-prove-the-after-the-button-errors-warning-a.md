---
id: SPB-126
title: "Live-prove the after-the-button errors Warning and sp-commit.ps1's refusal on 11.15"
type: task
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, 11.15]
depends_on: []
requested_by: 
---

# SPB-126 — Live-prove the after-the-button errors Warning and sp-commit.ps1's refusal on 11.15

## Context

Optional, from SPB-050 (2.27.0): the Warning that appears after the Commit window's button, and the hands-off sp-commit.ps1 route, were proven on stand-in windows only (planning/reviews/SPB-050-evidence/round2-probe.txt). Only the before-the-window Warning was seen live on 11.15.

## Acceptance criteria

- [ ] On an 11.15 proof copy with an error, the after-the-button Warning (if Studio Pro shows it) is answered No and refused (evidence in Notes), or Notes say Studio Pro never shows it there
- [ ] A hands-off commit.mjs with commitVia studio-pro refuses on the same copy

## Notes

Cancelled 2026-12-17: Josh dropped the tickets that only test something already built. The live check described here was not done.
