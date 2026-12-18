---
id: SPB-220
title: "Tidy the laptop's old suite caches, stale marketplace copy and 2.23.0 stash"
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

# SPB-220 — Tidy the laptop's old suite caches, stale marketplace copy and 2.23.0 stash

## Context

From SPB-208 (2026-12-18). On the laptop: plugin caches no project uses (titan 2.8.1, 2.13.0, 2.25.0, 2.32.0, 2.34.1; 2.21.0 and starter 2.1.0 recorded for a Talon Scheduler folder that no longer exists; merger account 2.32.0); the personal account's stale mendix-agentic marketplace copy (5b4e855, its open-app.ps1 still writes spb-box tokens); the checkout's stash@{0} holding a 2.23.0 draft (saved as planning/reviews/SPB-208-evidence/laptop-uncommitted.patch); the leftover %LOCALAPPDATA%\spb-box\kickoff\ folder and C:\Users\Josh\spb-box. Deleting needs Josh's OK.

## Acceptance criteria

- [x] Josh's decision on each item is recorded in Notes
- [x] Each item is deleted, archived or kept as he decided, with what was done listed
## Notes

2026-12-18, wave 4. Decision page http://studio-box-2:8765/spb-220-laptop-tidy.html (sizes measured first). Josh's answers: all eight items Delete. Evidence: planning/reviews/SPB-220-evidence/deleted.txt (and the two scripts).
- Deleted on the laptop: titan caches 2.8.1, 2.13.0, 2.25.0, 2.32.0, 2.34.1, 2.21.0 and starter 2.1.0; merger cache 2.32.0; the personal account's mendix-agentic marketplace clone (and its known_marketplaces.json entry); %LOCALAPPDATA%\spb-box\kickoff (spb-box now empty); C:\Users\Josh\spb-box; the Desktop patch (hash 5E374D62... = the repo copy planning/reviews/SPB-208-evidence/laptop-uncommitted.patch); the checkout's stash@{0} (2.23.0 draft) dropped.
- Records: installed_plugins.json lost the Talon Scheduler records (suite 2.21.0, starter 2.1.0) and, since Hubspot POC was retired and moved today (SPB-221), its two records too (suite 2.34.2, starter 2.3.1). Backups: installed_plugins.json.before-spb-220.bak, known_marketplaces.json.before-spb-220.bak.
- Kept: starter 2.3.1 cache (now used by no project; Hubspot POC was its only user) and the proof copies' old caches (1.10.0, 1.20.0, 2.2.0).

