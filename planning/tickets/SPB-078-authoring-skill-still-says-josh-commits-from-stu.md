---
id: SPB-078
title: Authoring skill still says Josh commits from Studio Pro — match the version-control skill
type: bug
status: done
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

- [x] The bullet says what is true now: Claude never calls `vc_commit` / `vc_push` itself (the guard blocks a direct call); commits, pushes and pulls go through the `version-control` skill (`vc.mjs`), which needs no ask. No other suite doc still says Josh commits every change himself (grep "commits from Studio Pro", "saved and uncommitted").
- [x] Plugin release with a CHANGELOG line; plugin tests pass; `release` branch moved.

## Notes

2026-12-10 (autonomous session wave 1):
- Code: e2f4b20, 5584790 (suite README, core.md, lib/settings.mjs floor-rule text, gate-6-summary, pre-commit-check, closing-gaps, lint-toolkit, studio-pro-authoring; starter new-mendix-project, scaffold-model-structure, scaffold-workspace templates CLAUDE.md and gitignore); release commit 3f71bef also fixed the starter's Sitting B8 row.
- Evidence: planning/reviews/spb-078-evidence/grep-before.txt (20 lines) and grep-after.txt.
- Tests: starter 8/8, suite 635/644 on the branch (3 timing failures that passed alone, 34/34).
- Review: one no-context round (core.md and settings.mjs contradicted the bullet; templates forbade the hands-off route); fixed.
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
