---
id: SPB-241
title: Take suite 1.21.0 on every project on the suite
type: chore
status: done
priority: P1
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, rollout]
depends_on: []
requested_by: 
---

# SPB-241 — Take suite 1.21.0 on every project on the suite

## Context

Josh, 2026-11-06, closing SPB-240 - put the new version on every project. 1.21.0 adds version-control (commit, push, pull, branches when Josh asks, with a Yes/No box); it has no mirror engine change. Each project: suite upgrade, workspace doctor. Then the first real use: Josh asks for a commit in WebCoQuote and confirms the box.

## Acceptance criteria

- [x] Release cut: tag `mendix-agentic--v1.21.0` and `release` both at 6b64646 (`git ls-remote` in the session)
- [x] Titan Time, Brookfield, WebCoQuote, Ameristar Orion X and DataConnect each upgraded 1.20.0 -> 1.21.0, recorded in `.claude/mendix-project.json` (`raw/<project>-upgrade.txt`, exit 0)
- [x] Each project's workspace doctor on the installed 1.21.0 says "All clear" (`raw/<project>-doctor.txt`, exit 0)
- [x] The installed copy carries guard-vc and version-control, and its git guard lets its own vc.mjs through (`raw/installed-guard-git.txt`)
- [x] Brookfield and Ameristar's settings change committed and pushed; nothing committed for WebCoQuote, Titan Time or DataConnect (`raw/brookfield-git.txt`, `raw/ameristar-git.txt`)

## Notes

Summary: `planning/reviews/rollout-1.21.0/summary.txt`. The first real use (Josh's) is SPB-242.
