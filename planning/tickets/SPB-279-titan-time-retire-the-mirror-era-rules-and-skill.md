---
id: SPB-279
title: Titan Time — retire the mirror-era rules and skills inside the checkout
type: task
status: backlog
priority: P1
epic: SPB-265
estimate: M
assignee: josh
labels: [workflow]
depends_on: []
requested_by: 
---

# SPB-279 — Titan Time — retire the mirror-era rules and skills inside the checkout

## Context

SPB-269 rollout (2026-11-13) updated the Titan Time workspace (settings, root CLAUDE.md, shared/CLAUDE.md) but sessions still load main/CLAUDE.md (root @import and workflow.rules), the checkout copy, which still describes the mirror, old gate names and the styling fast lane. Titan's own skills in main/.claude/skills (screen-demo records the mirror dev server; pre-commit-check names mirror flows; ui-research uses the fast lane and ui/src) and main/.ai-context/skills/studio-pro-mcp.md, main/docs/README.md, css-grid-tables.md, DATA-MIGRATIONS.md still reference it. Needs tt-instance.ps1 sync and Josh's Studio Pro commit. Also: reservedPorts 5173/5174 (old mirror dev ports); broken linked worktree C:/Users/Josh/Mendix/spb-172-proof/tt-ui-branch (git worktree repair from the held repo, or delete); workspace README/TODO-TICKETS mirror lines.

## Acceptance criteria

- [ ] 

## Notes
- 2026-11-13 (SPB-283): main/.claude/settings.json comments `_comment`, `_comment_e2e_loop`, `_comment_removed_2026_09_08` still describe the removed git guard and git.freeRepos; update them in the same sync.
