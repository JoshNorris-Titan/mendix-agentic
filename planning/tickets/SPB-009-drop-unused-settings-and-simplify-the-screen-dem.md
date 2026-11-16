---
id: SPB-009
title: Drop unused settings and simplify the screen-demo sign-in
type: chore
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite, cut-review]
depends_on: []
requested_by: 
---

# SPB-009 — Drop unused settings and simplify the screen-demo sign-in

## Context

About 15 settings no project sets; screenDemo.deployed sign-in keys only Titan Time sets. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [x] Unused settings removed from lib/settings.mjs, their readers and the README table, each becoming a fixed default (Brookfield's file checked first)
- [x] screenDemo.deployed reduced to url and changeAccounts, the rest at Mendix's standard login; Titan Time's file still works
- [x] The autonomous.* settings added to the README table
- [x] Plugin tests pass
- [x] Diff reviewed by a fresh no-context subagent

## Notes

**Evidence (2026-11-16).** 17 unused settings fixed (Brookfield and five projects checked: none set them); deployedSettings on Titan Time's file returns url, signInPath, usernameField, passwordField, signInButton, passwordEnv, changeAccounts, so its sign-in still works (the sign-in keys were kept after review); autonomous.* rows added to the README. Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
