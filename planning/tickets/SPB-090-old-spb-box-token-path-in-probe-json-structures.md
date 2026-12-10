---
id: SPB-090
title: Old spb-box token path in probe-json-structures and the planning prove scripts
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

# SPB-090 — Old spb-box token path in probe-json-structures and the planning prove scripts

## Context

From SPB-044 (2026-12-10): open-app.ps1 now writes the model-service token to %LOCALAPPDATA%\mendix-agentic\<app>.model-token (model.mjs tokenFileFor), but the suite's probe-json-structures.mjs:58 and planning prove-*/copy-client scripts still read %LOCALAPPDATA%\spb-box\. Point them at tokenFileFor.

## Acceptance criteria

- [ ] 

## Notes
