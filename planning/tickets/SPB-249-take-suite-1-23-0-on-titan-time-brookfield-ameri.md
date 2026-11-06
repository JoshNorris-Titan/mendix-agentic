---
id: SPB-249
title: Take suite 1.23.0 on Titan Time, Brookfield, Ameristar Orion X and DataConnect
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

# SPB-249 — Take suite 1.23.0 on Titan Time, Brookfield, Ameristar Orion X and DataConnect

## Context

Josh, 2026-11-06, after the WebCoQuote rollout (SPB-248): 'roll it out to the other projects too'. As SPB-244: suite upgrade and workspace doctor per project; Brookfield's and Ameristar's settings change committed and pushed, Titan Time and DataConnect have no workspace repo.

## Acceptance criteria

- [x] Titan Time, Brookfield, Ameristar Orion X and DataConnect each upgraded 1.22.0 -> 1.23.0, recorded in `.claude/mendix-project.json` (`raw/<project>-upgrade.txt`, exit 0)
- [x] Each project's workspace doctor on the installed 1.23.0 says "All clear" (`raw/<project>-doctor.txt`, exit 0)
- [x] Brookfield's and Ameristar's settings change committed and pushed; nothing committed for Titan Time or DataConnect

## Notes

Done 2026-11-06. Evidence: `planning/reviews/rollout-1.23.0/summary.txt` and `raw/` (upgrade --check, upgrade and doctor per
project, exit 0 / All clear; Brookfield 7252a2a and Ameristar 5266bbf pushed, mendix-project.json only). With SPB-248,
every project on the suite is on 1.23.0.
