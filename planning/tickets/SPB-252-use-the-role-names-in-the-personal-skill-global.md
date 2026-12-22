---
id: SPB-252
title: Use the role names in the personal skill, global instructions and this repo
type: task
status: backlog
priority: P2
epic: SPB-247
estimate: M
assignee: josh
labels: []
depends_on: [SPB-251]
requested_by: 
---

# SPB-252 — Use the role names in the personal skill, global instructions and this repo

## Context

Josh wants the same names in his non-Mendix repos (2026-12-22). Outside the suite, only Gate 1 exists as a skill, so those repos
get the Project Manager for now. See SPB-247.

## Acceptance criteria

- [ ] The personal `gate-1` skill is `project-manager`, its shared core matches the suite's word for word (the suite's test passes), and "gate 1" still starts it.
- [ ] In a Mendix workspace the suite's Project Manager is used, not the personal one.
- [ ] The global instructions and the personal skills that mention gates (`address-comments`, `autonomous-session`, `github-updates`) use the role names.
- [ ] This repo's `CLAUDE.md`, `planning/PLAN.md` and its own skills use the role names.
- [ ] The change is on every machine and account that has the personal skill; list each in Notes.
- [ ] Non-Mendix repos whose instructions mention gates are listed and updated.

## Notes

Checked on studio-box-2's titan account only (2026-12-22): the other machines, the personal and merger accounts, and the
non-Mendix repos haven't been looked at yet. Do the skill rename right after the release, since the suite's test compares the two.
