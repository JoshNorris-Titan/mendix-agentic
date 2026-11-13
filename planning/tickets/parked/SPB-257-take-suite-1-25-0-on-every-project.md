---
id: SPB-257
title: Take suite 1.25.0 on every project
type: task
status: backlog
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-257 — Take suite 1.25.0 on every project

## Context

Found closing SPB-254 and SPB-255 (suite 1.25.0, 2026-11-07). Each project moves to 1.25.0 with mendix-agentic:upgrade-suite once the 1.24.0 rollout (SPB-252) is settled. The changelog says a project must do nothing; the move to 1.25.0 still runs the upgrade script of the version the project has now, and the first session start after it says nothing about releases until the background check has run again.

## Acceptance criteria

- [ ] Titan Time, Brookfield, WebCoQuote, Ameristar Orion X and DataConnect each record suite 1.25.0 in .claude/mendix-project.json, from the upgrade-suite run's output
- [ ] The workspace doctor is clean on each after the move

## Notes

2026-11-08: suite 1.26.0 is out (SPB-263 covers it); a project still on 1.24.0 can go straight to 1.26.0, which closes
this ticket's criteria too if recorded as 1.26.0.
