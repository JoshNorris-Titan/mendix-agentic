---
id: SPB-217
title: "apps.json entries for proof copies that don't exist on studio-box-2"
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

# SPB-217 — apps.json entries for proof copies that don't exist on studio-box-2

## Context

From SPB-197 (2026-12-18). planning/tools/apps.json's ameristar-proof (spb-015-proof) and ameristar-1115-vc (spb-069-proof) point at folders that don't exist on studio-box-2 (also throwaway-1117's spb-throwaway-1117). They may exist on the laptop or studio-box-1, or be stale.

## Acceptance criteria

- [x] Each apps.json entry's folder is checked on the laptop, studio-box-1 and studio-box-2
- [x] Entries whose copy exists nowhere are removed, or marked with where they live, and apps.test.mjs passes

## Notes

2026-12-18, wave 4, shipped in mendix-agentic 2.38.0 (planning tools; no plugin change). Evidence: planning/reviews/SPB-217-evidence/ (apps-json-check.txt, check.ps1, tests*.txt).
- All 14 entries checked on the laptop, studio-box-1 and studio-box-2 (42 rows, apps-json-check.txt). No copy is missing everywhere, so none removed; every entry now has a "hosts" list, and apps.json has a "machines" table (CODINGJOSH = laptop, DESKTOP-L443UJU = studio-box-1, DESKTOP-7AKO0SC = studio-box-2). open-app.ps1 names the hosts and this machine by its label when the .mpr isn't here. Tests: apps.test.mjs and open-app.test.mjs, planning 66/66 on main after merge.
- Commits baa00c2, 07b6343; two no-context reviews (findings fixed: machine label).

