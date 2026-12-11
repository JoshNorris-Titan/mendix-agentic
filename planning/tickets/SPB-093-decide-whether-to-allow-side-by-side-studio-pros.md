---
id: SPB-093
title: Decide whether to allow side-by-side Studio Pros on 11.12.6 and 11.15
type: spike
status: in-progress
priority: P3
epic: 
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-093 — Decide whether to allow side-by-side Studio Pros on 11.12.6 and 11.15

## Context

From SPB-049 (2026-12-10): Josh chose '11.17 only until proven'. Repeat SPB-049's proof (two copies, own ports, close either, joint launch) on 11.12.6 and 11.15.0; if it holds, add them to SIDE_BY_SIDE_VERSIONS in launch.mjs.

## Acceptance criteria

This round covers 11.15.0 only (11.12.6 follows in a later round).

- [ ] 11.15.0: two copies of Ameristar Orion X (spb-1115-proof and a second full copy, each with its own local bare remote holding refs/notes/mx_metadata) are set up with their own MCP and model ports, used by no other app, and named in apps.json.
- [ ] 11.15.0: with the first copy open, the second launches; both answer at once, each MCP port served by its own Studio Pro with its own app (which-app.mjs PROVEN for each) and each model service answering on its own port.
- [ ] 11.15.0: closing either copy leaves the other answering on its MCP and model ports.
- [ ] 11.15.0: a joint launch (both started together) opens them one after the other under the version's launch lock, both PROVEN on their own ports, none MOVED.
- [ ] 11.15.0: memory (free memory, Studio Pro working sets) is logged through every run into the evidence.
- [ ] If the proof holds, 11.15.0 is added to SIDE_BY_SIDE_VERSIONS with tests updated and passing; if not, what failed is recorded here and nothing in the suite changes.
- [ ] At the end both copies are closed, no .mpr.lock is left, and the 11.15.0 MCP port setting is back at 7790 (Settings.sqlite backed up first).
- [ ] 11.12.6: the same proof (later round).

## Notes
