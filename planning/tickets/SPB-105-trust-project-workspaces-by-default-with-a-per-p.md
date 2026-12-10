---
id: SPB-105
title: Trust project workspaces by default, with a per-project opt-out
type: story
status: in-progress
priority: P3
epic: 
estimate: M
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-105 — Trust project workspaces by default, with a per-project opt-out

## Context

From SPB-103 (2026-12-10): Josh decided every project workspace is trusted in Claude Code by default, and some projects opt out. Needs a setting in mendix-project.json for the opt-out and a step that trusts the workspace (it writes ~/.claude.json, which Josh has now approved for this).

## Acceptance criteria

- [ ] mendix-project.json has a setting that opts a workspace out of trust; trusted is the default
- [ ] A step (kickoff or onboarding) trusts the workspace in Claude Code unless it opts out, and leaves other projects' entries alone
- [ ] A hand session in a trusted workspace gets the project's allow list (evidence in Notes)
- [ ] Shipped in a suite release, with a CHANGELOG note saying what a project must do

## Notes
