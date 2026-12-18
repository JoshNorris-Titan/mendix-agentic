---
id: SPB-231
title: Prune stale agent worktrees on studio-box-1
type: chore
status: backlog
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-231 — Prune stale agent worktrees on studio-box-1

## Context

From SPB-219 (2026-12-18). studio-box-1's mendix-agentic checkout has 10 stale agent worktrees under .claude\worktrees\ plus the mai-sb-fix worktree on sb-laptop-tickets. Six hold old planning tools that still read %LOCALAPPDATA%\spb-box. Check each for unmerged commits or uncommitted work, then remove the merged ones (git worktree remove) with Josh's OK. Box 2 has a similar set.

## Acceptance criteria

- [ ] 

## Notes
