---
id: SPB-269
title: Every project takes the mirror-free suite release and loses its mirror
type: task
status: in-review
priority: P1
epic: SPB-265
estimate: M
assignee: josh
labels: [mirror, suite]
depends_on: [SPB-266, SPB-267, SPB-268]
requested_by: 
---

# SPB-269 — Every project takes the mirror-free suite release and loses its mirror

## Context

Child of SPB-265. After the major release: upgrade WebCoQuote, Titan Time, Brookfield, Ameristar Orion X, DataConnect; drop mirror settings and gate renames; Titan Time and WebCoQuote allow running the app and record demos in the local app; mirror folders to a 30-day holding folder; GitHub backups titan-time-ui, ameristar-orion-x-mirror, brookfield-timesheet-isv-mirror archived read-only. WebCoQuote: no tooling commits.

## Acceptance criteria

- [x] All five projects run suite 2.0.0 (`"suite": "2.0.0"` recorded) and the 2.0.0 workspace doctor reports no retired settings: Titan Time, WebCoQuote, Brookfield, Ameristar, DataConnect.
- [x] Titan Time and WebCoQuote have `allowRunApp: true` and `screenDemo.target: "app"`; their own CLAUDE.md rules describe the six gates and no mirror.
- [x] Titan Time, WebCoQuote and Brookfield mirror folders are in `C:\Users\Josh\_to-delete\2026-11-13\` (delete on or after 2026-12-13).
- [ ] Ameristar's `mirror/` is in `C:\Users\Josh\_to-delete\2026-11-13\ameristar-mirror` and its `/mirror/` `.gitignore` lines are dropped.
- [x] GitHub repos titan-time-ui, ameristar-orion-x-mirror and brookfield-timesheet-isv-mirror are archived (read-only).
- [x] `%LOCALAPPDATA%\mendix-agentic\nightly\` is removed, and no nightly scheduled task remains.
- [x] Commits follow each project's rules: Brookfield and Ameristar committed and pushed; WebCoQuote, Titan Time and DataConnect have working-tree changes only.

## Notes

**Evidence (2026-11-13, orchestrator).** Per-project folders are in `planning/reviews/spb-269-evidence/`: the settings file before and after, the doctor's output before and after, the upgrade output, and the mirror folder's git state.
- **Titan Time:** doctor 8 → clear. `ui/` was clean, `main` and `spb-172-split-mixed-tests` level with origin, moved to holding.
- **WebCoQuote:** doctor 10 → clear. `ui/` (no remote; 292 uncommitted files kept as they were) moved to holding.
- **Brookfield:** doctor clear before and after. Commit 834c0b7 pushed. The mirror was clean, level with origin, and is in holding.
- **Ameristar:** `mirror.plannedRoles` removed. Commit 0a8aea0 pushed.
  - The mirror is **not moved**: vite dev servers pid 2180 (:5291) and pid 18592 (:5173) hold it.
  - The orchestrator's attempt to stop them and move the folder was refused by the permission check, so this waits on Josh.
  - The mirror holds about 83 uncommitted files that were never pushed. They are kept in place.
- **DataConnect:** `"mirror"` removed from `workflow.skip`, and CLAUDE.md now names the six gates. Working tree only. Its `backup.ps1` is left for Josh.
- **GitHub:** `gh repo archive` was run for all three; `gh repo view --json isArchived` returns true for each.
- **Nightly:** the folder was empty and is deleted. `schtasks` shows no nightly task.
- **Split out:** Titan Time's checkout copy of its rules and skills (`main/CLAUDE.md`, `screen-demo`, `ui-research`, `pre-commit-check`) is still mirror-era; it needs `tt-instance.ps1 sync` and Josh's Studio Pro commit (SPB-279).
- **Other follow-ups:** SPB-280 (concurrent upgrades collide on the marketplace clone), SPB-281 (Brookfield BT-110), SPB-282 (Ameristar reviewer memories).
- **Josh to confirm:** the TT and WQ rule "Claude never runs" is narrowed to "may run the app locally (allowRunApp), after Josh's Ctrl+S".
