---
id: SPB-252
title: Take suite 1.24.0 on every project
type: task
status: done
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

- [x] WebCoQuote, Titan Time, Brookfield, Ameristar Orion X and DataConnect each upgraded 1.23.0 -> 1.24.0, recorded in `.claude/mendix-project.json` (`planning/reviews/rollout-1.24.0/raw/<project>-upgrade.txt`, exit 0)
- [x] Each project's workspace doctor on the installed 1.24.0 says "All clear" (`raw/<project>-doctor.txt`)
- [x] Settings change committed and pushed only where it was for 1.23.0 (Brookfield, Ameristar); nothing committed for the others

## Notes

Done 2026-11-07. Released first: tag mendix-agentic--v1.24.0 = 430f91b = origin/release = origin/main. Evidence: `planning/reviews/rollout-1.24.0/summary.txt` and `raw/` (upgrade --check, upgrade and doctor per project: exit 0, 1.23.0 -> 1.24.0, All clear on the installed 1.24.0; Brookfield 50a1664 and Ameristar 1c17179 pushed, mendix-project.json only; WebCoQuote, Titan Time and DataConnect have no workspace repo). Every project on the suite is on 1.24.0.
