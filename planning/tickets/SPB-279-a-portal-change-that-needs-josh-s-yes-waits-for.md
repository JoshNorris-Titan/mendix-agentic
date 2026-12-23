---
id: SPB-279
title: "A Portal change that needs Josh's yes waits for a yes he types"
type: bug
status: in-progress
priority: P0
epic: SPB-263
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-279 — A Portal change that needs Josh's yes waits for a yes he types

## Context

On 2026-12-23 a real restore on Titan Time Development started without Josh's yes. The guard answered 'ask', but Claude Code 2.1.357 ran the command four seconds later and he had pressed nothing. It was stopped during its fresh backup, so no data was touched. Six fresh sessions showed the box as they should, so the cause isn't known; the session runs inside the Workflow app, which is connected to Claude Code's permission requests. Suite 3.3.0 relies on the same box for a Production deploy.

## Acceptance criteria

- [ ] 

## Notes
