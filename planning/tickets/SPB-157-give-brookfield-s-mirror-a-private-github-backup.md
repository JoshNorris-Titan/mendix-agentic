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

- [x] Brookfield's mirror has a private GitHub remote (made by Josh) and its history is pushed
- [x] Brookfield's CLAUDE.md or settings say where the mirror is backed up

## Notes

2026-11-05 (Josh approved creating the repository; made with `gh` on his account):
- `gh repo create JoshNorris-Titan/brookfield-timesheet-isv-mirror --private`, named after the workspace's own repository (`brookfield-timesheet-isv`) the way Ameristar's is (`ameristar-orion-x-mirror`). https://github.com/JoshNorris-Titan/brookfield-timesheet-isv-mirror
- In `Brookfield\mirror`: `git remote add origin https://JoshNorris-Titan@github.com/JoshNorris-Titan/brookfield-timesheet-isv-mirror.git`, `git push -u origin main`. `git status -sb` shows `## main...origin/main`; `gh repo view` says `"visibility":"PRIVATE"`; the remote's commits are `ba3ab46`, `ed136a1`, `039bbf5`, `11d8e1d` (the whole local history, including SPB-139's `039bbf5` and `ed136a1`).
- Brookfield `CLAUDE.md` → *Where things are* now says the mirror is backed up to that repository as its `origin` (the workspace backup skips `/mirror/`). Workspace commit `b0a95d9`, pushed. `mirror.remote` stays unset (true) and `git.freeRepos` lists `mirror`, so later mirror saves push on their own.
