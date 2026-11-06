---
id: SPB-135
title: Recheck on 11.15 the engine abilities only ever seen on 11.12
type: spike
status: in-progress
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-135 — Recheck on 11.15 the engine abilities only ever seen on 11.12

## Context

Filed from SPB-126 (2026-11-04). WebCoQuote's abilities merged into the suite's mirror engine were measured on Studio Pro 11.12 only and sit behind version switches or carry an 'measured on 11.12 only' note: the stock Atlas layouts, the sliding side menu (ScrollContainer), the container classes on outermost layout grids (LayoutGrid, translator/patch/stale.ts), glyph icons, snippet rendering, the group box / snippet key renames (src/model/light.ts RENAMES_BEFORE_11_15), the device profile class (src/app/profile.ts), page-parameter mapping shapes, FileUploader keys, the port's whole-page re-sort and ped_check_errors' documents shape. Each needs one run on an 11.15 app (Ameristar's or the throwaway) to lift the switch or keep it.

## Acceptance criteria

- [ ] 

## Notes
