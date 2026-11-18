---
id: SPB-044
title: open-app.ps1 takes the model port from apps.json, not the project file
type: chore
status: backlog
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

## Acceptance criteria

- [ ] 

## Notes
