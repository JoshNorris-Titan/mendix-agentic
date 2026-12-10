---
id: SPB-044
title: open-app.ps1 takes the model port from apps.json, not the project file
type: chore
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [tooling]
depends_on: []
requested_by: 
---

# SPB-044 — open-app.ps1 takes the model port from apps.json, not the project file

## Context

Found in SPB-031 (2026-11-17). Brookfield's .claude/mendix-project.json got autonomous.modelPort 8795, but open-app.ps1 opened it with no model service because planning/tools/apps.json had no modelPort for brookfield. Fixed by hand in apps.json. Any project whose autonomous section changes can drift the same way. Option: have open-app.ps1 read modelPort and studioProArgs from the project's mendix-project.json when the app maps to a real workspace, keeping apps.json values for proof copies.

Also (SPB-031 review): open-app.ps1 writes the model-service token to %LOCALAPPDATA%spb-box<app>.model-token, while the suite's skills/autonomous/scripts/model.mjs reads %LOCALAPPDATA%mendix-agentic<autonomous.app>.model-token. With Brookfield opened through open-app.ps1, a hands-off run there finds no token or a stale one and every model call is refused. Brookfield is the first real project where both launchers start the model service on the same port.

## Acceptance criteria

- [ ] 

## Notes
