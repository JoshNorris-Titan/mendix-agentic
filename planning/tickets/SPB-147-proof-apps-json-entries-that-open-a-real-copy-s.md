---
id: SPB-147
title: "Proof apps.json entries that open a real copy's .mpr on a port its workspace doesn't use"
type: chore
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: [planning-tools]
depends_on: []
requested_by: 
---

# SPB-147 — Proof apps.json entries that open a real copy's .mpr on a port its workspace doesn't use

## Context

From SPB-093 (2026-12-11): apps.json throwaway-1126-a (7804) and ameristar-1115-a (7802) open the same .mpr as throwaway (7796) and ameristar-1115-proof (7790); they name no workspace, so open-app.ps1 doesn't warn that the port differs from the workspace's.

## Acceptance criteria

- [x] The entries are removed or given a workspace so open-app warns
## Notes
- 2026-12-18 (merged dc07f75): `ameristar-1115-a` and `throwaway-1126-a` removed from planning/tools/apps.json (nothing depended on them; only SPB-093 logs and check.ps1 named their tokens). A test checks each .mpr (with ~ resolved) comes from one entry only (`open-app.test.mjs`). Review: two rounds.
