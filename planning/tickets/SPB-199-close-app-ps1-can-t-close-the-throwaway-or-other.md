---
id: SPB-199
title: "close-app.ps1 can't close the throwaway or other planning apps"
type: bug
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-199 — close-app.ps1 can't close the throwaway or other planning apps

## Context

From SPB-135 (2026-12-17). planning/tools/open-app.ps1 opens the throwaway and other planning apps, but the suite's close-app.ps1 refuses them: 'no workspace' from the repo, and 'hasn't switched the autonomous mode on' with MENDIX_WORKSPACE set, because the throwaway's settings have no autonomous block. Lane work then closes Studio Pro by hand (lock pid check, CloseMainWindow).

## Acceptance criteria

- [x] A close route for apps.json apps (planning/tools/close-app.ps1 -App <name>, or an apps.json route in the suite's close-app) closes only the app's own Studio Pro, normally, after checking the lock's pid
- [x] It refuses an app whose lock names another app's Studio Pro, with a test
- [x] A save prompt is left open and reported, exit 1

## Notes
- 2026-12-18 (merged dc07f75; plan-only): AC1 — `planning/tools/close-app.ps1 -App <key>` closes only a running Studio Pro that holds the app's lock and whose command line names the app's .mpr by full path, with matching start time, by CloseMainWindow, never forced; live: closed throwaway and throwaway-1126-b, Titan Time untouched; used again in SPB-206's re-proof. AC2 — a lock naming another app's Studio Pro is refused with that app named (live decoy, `close-app.test.mjs`, fails on the old code). AC3 — a save prompt is left open and reported, exit 1 (code and source test; not shown live, no unsaved change to raise one).
