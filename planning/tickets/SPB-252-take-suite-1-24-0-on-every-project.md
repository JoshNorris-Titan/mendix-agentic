---
id: SPB-252
title: Take suite 1.24.0 on every project
type: task
status: in-progress
priority: P1
epic: SPB-097
estimate: S
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-252 — Take suite 1.24.0 on every project

## Context

Josh, 2026-11-07, approving SPB-250's evidence: 'release 1.24.0, then roll it out'. 1.24.0 adds opening Studio Pro by itself at session start (launch.onSessionStart, default true); a project must do nothing. As SPB-248/SPB-249: suite upgrade and workspace doctor per project (WebCoQuote, Titan Time, Brookfield, Ameristar Orion X, DataConnect); settings change committed and pushed only where the project keeps a workspace repo, as before.

## Acceptance criteria

- [ ] WebCoQuote, Titan Time, Brookfield, Ameristar Orion X and DataConnect each upgraded 1.23.0 -> 1.24.0, recorded in `.claude/mendix-project.json` (`planning/reviews/rollout-1.24.0/raw/<project>-upgrade.txt`, exit 0)
- [ ] Each project's workspace doctor on the installed 1.24.0 says "All clear" (`raw/<project>-doctor.txt`)
- [ ] Settings change committed and pushed only where it was for 1.23.0 (Brookfield, Ameristar); nothing committed for the others

## Notes
