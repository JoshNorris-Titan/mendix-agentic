---
id: SPB-034
title: Convert flows in Marketplace modules without asking Josh
type: story
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [nanoflows, suite]
depends_on: []
requested_by: 
---

# SPB-034 — Convert flows in Marketplace modules without asking Josh

## Context

Found closing SPB-021: convert-ui.ps1 can't reach a Marketplace module's flows because the App Explorer keeps them in a collapsed group, so convert-flow.mjs falls back to asking Josh. Converting Marketplace documents is rarely wanted (lost on module upgrade), so only worth doing if it comes up.

## Acceptance criteria

- [x] Before the fix, a Marketplace flow fails "Module row … not found" and the convert falls back to Josh (SPB-034-evidence/1-)
- [x] A flow in a Marketplace module, in a closed folder, with the App Explorer fully collapsed, converts to a nanoflow and back on 11.12.6 with no click from Josh; each read-back confirms it and that no other flow changed (13-; earlier 2-, 3-, 9-)
- [x] Converting in a Marketplace module prints a WARNING before and after naming the module, its version and that a Marketplace update undoes it; ordinary modules get none (13-; convert.mjs in a running test)
- [x] Ordinary modules still convert both ways and the search box gets its text back (13-, 4-)
- [x] A folder named after a module, a module below the first screen, another pane's rows and a changed grid under the pointer never lead to converting the wrong flow (stand-in tests in convert-ui-search.test.mjs)
- [x] Docs updated: mendix-nanoflows SKILL.md, tested-limits.md, research-notes

## Notes

Evidence (2026-12-21): planning/reviews/SPB-034-evidence/ 1- to 15-. Commits edb46d15, f0f6df22, 6c41bcb0, merged to main. Three no-context reviews: round 1 found a folder named after a module could make it convert the wrong flow, and no fallback when the search failed; round 2 found an off-screen module row and no check the clicked row was still the flow; all fixed, and I re-ran the convert tests on the final code (20/20). Full suites on merged main: 1171 pass / 0 fail / 8 skipped; starter 19/0; tools 66/0. Known limits: not tried on 11.12.2, 11.15.0, 11.17.0; fallback, paging and the changed-row refusal proven on a stand-in only. The throwaway was left with Studio Pro's staging of a deleted probe flow (MM SPB Throwaway.mpr, AD one mxunit), for Josh to decide. Released in mendix-agentic 2.41.0 / mendix-starter 2.3.7 (527b2b29, 2026-12-21).
