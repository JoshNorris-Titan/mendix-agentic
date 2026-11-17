---
id: SPB-042
title: Find why Studio Pro sometimes hangs on a model-service module create or delete
type: spike
status: backlog
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-042 — Find why Studio Pro sometimes hangs on a model-service module create or delete

## Context

Found in SPB-037 (2026-11-17). Saving a module's sortIndex hangs Studio Pro every time (handled: undo no longer does it). Separately, about twice in twenty proof runs a plain module create or delete through the model service never returned, Studio Pro's main thread stuck and MCP stopped answering; close, discard and reopen recovers. No cause found. Matters if sessions restructure modules often.

## Acceptance criteria

- [ ] 

## Notes
