---
id: SPB-231
title: Prune stale agent worktrees on studio-box-1
type: chore
status: done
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


- [x] Every stale worktree on studio-box-1 checked for uncommitted work and commits missing from origin/main
- [x] The merged, clean ones removed with their branches; none held unmerged or uncommitted work

## Notes

2026-12-18 (wave 5, Josh approved). All 11 (mai-sb-fix on sb-laptop-tickets plus 10 agent worktrees) were clean with 0 commits outside origin/main; each removed with git worktree remove and git branch -d (which refuses unmerged branches); an empty leftover folder removed. Box 1 now lists only the main worktree. Box 2's merged agent worktrees are pruned at the end of wave 5, after this wave's agents finish. Evidence: planning/reviews/SPB-231-evidence/box1-worktree-prune.txt.

