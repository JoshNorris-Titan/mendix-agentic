---
id: SPB-078
title: Authoring skill still says Josh commits from Studio Pro — match the version-control skill
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, docs]
depends_on: []
requested_by: 
---

# SPB-078 — Authoring skill still says Josh commits from Studio Pro — match the version-control skill

## Context

`plugins/mendix-agentic/skills/studio-pro-authoring/SKILL.md` (suite 2.23.1, the "Never commit or push the app"
bullet) says `vc_commit` and `vc_push` are blocked and "Josh reviews and commits from Studio Pro; a finished change is
saved and uncommitted." Since SPB-046 the `version-control` skill commits, pushes and pulls with no ask, and since
SPB-069 `vc.mjs` commits and pushes on 11.17 through those same handlers (the guard blocks only a direct call). An
agent reading the authoring skill alone would leave work uncommitted, or refuse a commit Josh asked for.

Noticed in the 2026-12-04 automation research and closing SPB-063; it was out of scope there.

## Acceptance criteria

- [ ] The bullet says what is true now: Claude never calls `vc_commit` / `vc_push` itself (the guard blocks a direct call); commits, pushes and pulls go through the `version-control` skill (`vc.mjs`), which needs no ask. No other suite doc still says Josh commits every change himself (grep "commits from Studio Pro", "saved and uncommitted").
- [ ] Plugin release with a CHANGELOG line; plugin tests pass; `release` branch moved.

## Notes
