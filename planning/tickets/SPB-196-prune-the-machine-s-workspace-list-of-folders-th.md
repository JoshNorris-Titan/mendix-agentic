---
id: SPB-196
title: "Prune the machine's workspace list of folders that are gone"
type: chore
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-196 — Prune the machine's workspace list of folders that are gone

## Context

From SPB-140 (2026-12-17). %LOCALAPPDATA%\mendix-agentic\workspaces keeps an entry for every workspace that ran setup or a hands-off run. Entries for deleted folders are skipped when read but never removed (300 gone entries took about 1-5 s to read). The doctor must stay read-only, so pruning belongs in setup.mjs while it holds the setup lock, and only for entries whose drive or share root still exists.

## Acceptance criteria

- [x] setup.mjs removes list entries whose folder is gone while it holds the setup lock, leaving entries on a missing drive or share alone
- [x] A test covers both
- [x] The workspace doctor stays read-only, and a running setup keeps its lock fresh so a slow share can't let another setup take it (tested)

## Notes
- 2026-12-18 (released in mendix-agentic 2.36.0): AC1 — `pruneWorkspaces()` runs only while setup holds the machine lock; removes an entry only on a plain not-found with its drive/share root present, re-checking the text and the folder just before removing; keeps missing drives, offline shares, unreadable folders, broken or relative entries. AC2 — test in `test/setup-ids.test.mjs` (fails on the old code: `SPB-196-evidence/old-code-fails.txt`). AC3 — the doctor never prunes (it imports only otherWorkspaces/reviewPortClashes); a running setup refreshes its lock between steps, and a briefly locked lock on Windows (EPERM/EBUSY/EACCES) is retried (tested with fs mocks). Reviewer probes: four setups at once, exactly one pruned, ports distinct. Review: three rounds.
