---
id: SPB-208
title: "Retire the laptop's stale checkout and old suite caches, then delete its spb-box token files"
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

# SPB-208 — Retire the laptop's stale checkout and old suite caches, then delete its spb-box token files

## Context

Split from SPB-122 (2026-12-18). The laptop's C:\Users\Josh\AppData\Local\spb-box holds 9 *.model-token files and a kickoff\ folder. They are still read by the laptop's own checkout of this repository (at 1cc2f1c, 2026-12-09, with 9 uncommitted changes: open-app.ps1, copy-client.mjs and the prove/probe scripts) and by old suite caches 2.8.1, 2.13.0, 2.21.0 and 2.25.0 (probe-json-structures.mjs). studio-box-2 has none; studio-box-1 wasn't checked (SSH from box 2 is refused).

## Acceptance criteria

- [x] The laptop's checkout is brought up to date or retired, with its uncommitted changes kept or handed to Josh first
- [x] Nothing on the laptop reads %LOCALAPPDATA%\spb-box (searched), then its token files are deleted
- [x] studio-box-1 is checked the same way, or the ticket says why it couldn't be

## Notes
- 2026-12-18 (wave 3, laptop over SSH): the laptop checkout's 9 uncommitted files were a 2.23.0 draft (plugin.json, CHANGELOG, README, hooks/after-tool.mjs, guard-vc.mjs, lib.mjs, private-value.ps1, two tests), saved as `planning/reviews/SPB-208-evidence/laptop-uncommitted.patch` (no secrets) and as stash@{0} "SPB-208: laptop uncommitted changes at 1cc2f1c (2.23.0 draft)...", then `git pull --ff-only` to 5191973 (clean). Searched checkouts, every account's plugin caches and marketplaces, scheduled tasks, env, processes, settings, workspaces' .claude and a ripgrep of C:\Users\Josh: nothing automatic or project-used reads spb-box; only hand-run probes in old caches (2.8.1, 2.13.0, 2.21.0, 2.25.0), the personal account's stale marketplace copy and spb-starter's work\tools\ms.mjs. The 9 *.model-token files were deleted; kickoff\ kept. studio-box-1 couldn't be checked: box 2's key is refused there (`Permission denied (publickey,...)`); split to SPB-219. Evidence: `planning/reviews/SPB-208-evidence/`.
- 2026-12-18 close-out: discovered work filed as SPB-216 to SPB-221; nothing invalidated or deferred; no decision records.
