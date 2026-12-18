---
id: SPB-217
title: "apps.json entries for proof copies that don't exist on studio-box-2"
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

# SPB-217 — apps.json entries for proof copies that don't exist on studio-box-2

## Context

From SPB-197 (2026-12-18). planning/tools/apps.json's ameristar-proof (spb-015-proof) and ameristar-1115-vc (spb-069-proof) point at folders that don't exist on studio-box-2 (also throwaway-1117's spb-throwaway-1117). They may exist on the laptop or studio-box-1, or be stale.

## Acceptance criteria

- [ ] Each apps.json entry's folder is checked on the laptop, studio-box-1 and studio-box-2
- [ ] Entries whose copy exists nowhere are removed, or marked with where they live, and apps.test.mjs passes

## Notes
