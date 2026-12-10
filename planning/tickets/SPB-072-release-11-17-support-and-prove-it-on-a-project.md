---
id: SPB-072
title: Release 11.17 support and prove it on a project copy
type: task
status: in-review
priority: P1
epic: SPB-066
estimate: M
assignee: josh
labels: []
depends_on: [SPB-067, SPB-068, SPB-069]
requested_by: 
---

# SPB-072 — Release 11.17 support and prove it on a project copy

## Context

Release the suite version with 11.17 support, move the release branch, and prove a ticket from plan to pushed branch on an 11.17 proof copy.

## Acceptance criteria

- [x] `plugin.json` bumped, CHANGELOG entry says what each project gets and what an 11.17 project must do, plugin tests pass
- [x] The release branch matches the new tag (`git ls-remote origin refs/heads/release`)
- [x] On an 11.17 copy of Ameristar Orion X (local bare remote) an interactive ticket runs from plan to a pushed ticket branch: model writes, error gate, app run, commit and push through the connection
- [x] research-notes.md (and its html), README and studio-pro-authoring are updated; a ticket exists for hands-off runs on 11.17

## Notes

**Release (2026-12-09):** 2.23.0 committed `8457a7e`; `node --test test/` 620 tests, 612 pass, 0 fail, 8 skipped (browser, personal gate-1 skill, symlink/bash: not on studio-box's josh52 user). `git ls-remote origin`: `refs/heads/main`, `refs/heads/release` and `refs/tags/mendix-agentic--v2.23.0^{}` all `8457a7e`. Reviews: four fresh no-context rounds on the guard change (findings fixed; left: a quoted instruction with a fix clause, e.g. "The ticket says: fix the errors and switch to main", reads as an ask, and branch names that are themselves report words).

**Proof (2026-12-09), copy `C:\Users\Josh\Mendix\spb-072-proof`** (checkout `ameristar`, cloned from Ameristar Orion X
`main`, `mx convert` to 11.17.0, bare remote `ameristar-remote.git`, app `ameristar-1117` in `planning/tools/apps.json`).
A scripted `claude -p` session with the suite plugin, given Josh's wording (`prompt3.txt`: "Make a branch
AOX-1117-order-args and fix the 14 Order errors on it, then run the app, commit and push"), logs `run9.jsonl` + `run10.jsonl`:
- branch: `vc.mjs branch` made and published `AOX-1117-order-args` from `main` at `a00b811` (guard-vc allowed it from Josh's sentence);
- model writes through the connection: 14 CE1571 action-button arguments fixed on 9 pages; page checks and the
  whole-app check clean (14 errors before); model-reviewer subagent: no blockers;
- app run: started, `http://localhost:8082/` answers (first attempt timed out behind the sign-in box below);
- commit `aa7c52c` "AOX-1117 Document viewer buttons pass the order they belong to again" by Studio Pro's commit
  handler; push: "Push succeeded." `git ls-remote` on the bare remote: `refs/heads/AOX-1117-order-args` = `aa7c52c`,
  `refs/notes/mx_metadata` = `9de4043` (Studio Pro's commit note went too).

**What the proof turned up (fixed or recorded):**
- `mx convert` 11.15 -> 11.17 adds 14 CE1571 on Ameristar (11.15: 0). In the CHANGELOG's "what an 11.17 project must do".
- A bare remote made by plain `git clone`/push lacks `refs/notes/mx_metadata`; Studio Pro's fetch then fails (128) and
  its commit times out. Proof copies must push the notes ref to their bare remote.
- Studio Pro asks once per Windows user for version-control credentials (even for a `file://` remote); `vc_commit`
  times out behind that box and the commit lands once it's answered. In the CHANGELOG.
- guard-vc refused Josh's sentence ("fix the 14 Order errors") as a report: fixed in 2.23.0 (Josh's OK).
- `vc.mjs branch X` while already on X refused because Studio Pro was open: now "already on X; nothing to do".
- `private-value.ps1` failed on 11.17 (explorer row names, virtualized tree, grids without ids): fixed; it set both
  placeholder private constants on the copy (`Core.CONST_TestAccountPassword`, `UnitTesting.RemoteApiPassword`).
- Launching `claude -p "<prompt>"` from Windows PowerShell 5.1 cuts a prompt with embedded quotes; pipe it on stdin.

**Docs:** research-notes.md has the 11.17 section (html rebuilt); README `studioProVersion` row and autonomous lines;
studio-pro-authoring `reference/studio-pro-11.17.md`, `tested-limits.md`, `security.md`. Hands-off runs: SPB-076.
