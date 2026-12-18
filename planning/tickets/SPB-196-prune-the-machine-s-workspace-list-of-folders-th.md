---
id: SPB-196
title: "Prune the machine's workspace list of folders that are gone"
type: chore
status: in-progress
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

- [ ] setup.mjs removes list entries whose folder is gone while it holds the setup lock, leaving entries on a missing drive or share alone
- [ ] A test covers both
- [ ] 

## Notes
