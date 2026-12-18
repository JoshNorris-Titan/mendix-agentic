---
id: SPB-148
title: Talon Scheduler and Ameristar Orion X share reviewPort 8810 and can now be open together
type: bug
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, studio-box]
depends_on: []
requested_by: 
---

# SPB-148 — Talon Scheduler and Ameristar Orion X share reviewPort 8810 and can now be open together

## Context

From SPB-093 (2026-12-11): both are 11.15.0 workspaces on studio-box with reviewPort 8810; with 11.15.0 side by side the suite can open both, and two hands-off runs would collide in serve.mjs's listen. Related: SPB-140.

## Acceptance criteria

- [x] One of them moves to its own reviewPort (project setting) or the doctor flags the clash across workspaces
## Notes
- 2026-12-17: Talon Scheduler moved to `autonomous.reviewPort` 8812 (Talon repo commit 2f990f5, pushed; only that line committed, its other uncommitted changes left alone): `SPB-148-evidence/talon-port-commit.txt`. The 2.35.0 doctor also flags such a clash across workspaces: `doctor-talon-as-8810.txt` (warns on the old setting), `doctor-both-now.txt` (Talon clear). Follow-up: SPB-205 (the laptop's forward still points at 8810).
