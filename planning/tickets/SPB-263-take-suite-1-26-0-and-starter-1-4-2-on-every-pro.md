---
id: SPB-263
title: Take suite 1.26.0 and starter 1.4.2 on every project
type: task
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-263 — Take suite 1.26.0 and starter 1.4.2 on every project

## Context

Found closing SPB-256, SPB-258 and SPB-262 (suite 1.26.0, starter 1.4.2, 2026-11-08). Each project moves to 1.26.0 with mendix-agentic:upgrade-suite; a project can go straight from 1.24.0 or 1.25.0 (SPB-257) to 1.26.0. The changelog says a project must do nothing; from 1.26.0 the session-start open and revive refuse while another agent holds the input lock, and revive should be run as a background command (up to about 15 minutes). If nothing here is rolled out, a session start can still launch and focus Studio Pro while studio-agentic's AI Studio driver is clicking.

## Acceptance criteria

- [ ] Titan Time, Brookfield, WebCoQuote, Ameristar Orion X and DataConnect each record suite 1.26.0 in .claude/mendix-project.json, from the upgrade-suite run's output
- [ ] The workspace doctor is clean on each after the move

## Notes
