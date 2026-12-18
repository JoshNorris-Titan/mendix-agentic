---
id: SPB-205
title: "Talon Scheduler's review page forward on the laptop still points at 8810"
type: chore
status: done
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

- [x] The laptop's forwards for Talon's review page point at port 8812 on both boxes (the setting found and changed)
- [x] CLAUDE.md's Talon paragraph names the new forward

## Notes
- 2026-12-18 (wave 3, laptop over SSH): the forwards are the Workflow app's `C:\Users\Josh\AppData\Local\workflow\hosts.json` `ports` lists (local port = 10000 x host position + port). Both box entries went from `[8080, 7796, 8081, 8810, 8000]` to `[8080, 7796, 8081, 8810, 8812, 8000]` (backup `hosts.json.bak-spb205-20261218`): Talon is now localhost:18812 / 28812; 18810 / 28810 stay and reach Ameristar's 8810. Route proven with a temporary server on box 2's 8812 and a temporary `ssh -L 28812` on the laptop: 200 (`planning/reviews/SPB-205-evidence/laptop-forward.txt`). Workflow reads hosts.json at startup only, so the new forward goes live when Josh next restarts Workflow. CLAUDE.md's Talon and studio-box-2 paragraphs updated.
- 2026-12-18 close-out: discovered work filed as SPB-216 to SPB-221; nothing invalidated or deferred; no decision records.
