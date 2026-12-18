---
id: SPB-199
title: "close-app.ps1 can't close the throwaway or other planning apps"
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

# SPB-199 — close-app.ps1 can't close the throwaway or other planning apps

## Context

From SPB-135 (2026-12-17). planning/tools/open-app.ps1 opens the throwaway and other planning apps, but the suite's close-app.ps1 refuses them: 'no workspace' from the repo, and 'hasn't switched the autonomous mode on' with MENDIX_WORKSPACE set, because the throwaway's settings have no autonomous block. Lane work then closes Studio Pro by hand (lock pid check, CloseMainWindow).

## Acceptance criteria

- [ ] A close route for apps.json apps (planning/tools/close-app.ps1 -App <name>, or an apps.json route in the suite's close-app) closes only the app's own Studio Pro, normally, after checking the lock's pid
- [ ] It refuses an app whose lock names another app's Studio Pro, with a test
- [ ] 

## Notes
