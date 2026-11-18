---
id: SPB-031
title: "Merge Brookfield's autonomous-section branch"
type: chore
status: in-progress
priority: P2
epic: SPB-026
estimate: S
assignee: josh
labels: [rollout]
depends_on: []
requested_by: 
---

# SPB-031 — Merge Brookfield's autonomous-section branch

## Context

SPB-030 switched on the suite's `autonomous` section for Brookfield on branch `chore/suite-autonomous-model-service` (91f014b, pushed). Until it's on `main`, Brookfield's Studio Pro opens without the model service, so suite 2.6.0's JSON commands can't run there. Brookfield's `main` has an uncommitted `"suite": "2.3.1"` edit in the same file, so `git merge` refuses until that edit is committed or dropped.

## Acceptance criteria

- [ ] Brookfield's `main` working-tree edit to `.claude/mendix-project.json` is committed or dropped (Josh's call)
- [ ] The branch is merged to Brookfield `main`, and `.claude/mendix-project.json` there has `autonomous.modelPort` 8795 and `reviewPort` 8816
- [ ] Opening Brookfield through `open-app.ps1` prints a model service line

## Notes
