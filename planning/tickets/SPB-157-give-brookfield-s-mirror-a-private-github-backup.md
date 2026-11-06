---
id: SPB-157
title: "Give Brookfield's mirror a private GitHub backup"
type: task
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [brookfield]
depends_on: []
requested_by: 
---

# SPB-157 — Give Brookfield's mirror a private GitHub backup

## Context

From SPB-139's evidence (Josh, 2026-11-04: ticket a private GitHub backup for the preview). Brookfield's mirror (C:\Users\Josh\code\JoshNorris-Titan\Brookfield\mirror, commits 039bbf5, ed136a1) has no remote, and the workspace backup ignores /mirror/, so its history is on this machine only. mirror.remote is unset (defaults to true) and git.freeRepos lists mirror, so pushes would go through once a remote exists. Creating the GitHub repository is Josh's step (outward). Titan Time's and WebCoQuote's mirrors have no remote either; whether they should is a separate question.

## Acceptance criteria

- [ ] Brookfield's mirror has a private GitHub remote (made by Josh) and its history is pushed
- [ ] Brookfield's CLAUDE.md or settings say where the mirror is backed up

## Notes
