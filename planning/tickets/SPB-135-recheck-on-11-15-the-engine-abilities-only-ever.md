---
id: SPB-135
title: Recheck on 11.15 the engine abilities only ever seen on 11.12
type: spike
status: in-review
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

- [x] Every ability measured on 11.12 only got one run on 11.15 where Ameristar has it, and its switch was lifted or kept with the reason recorded
- [x] What Ameristar has none of is filed for a probe page (SPB-196)

## Notes

Evidence 2026-11-05: merged 6910afa (ba1b4a2, review fix 319df17). Lifted: Atlas layouts (Atlas Core 4.5.0; drift checks now run routinely on Ameristar - 11.15 imports layout snippets instead of inlining them), toggleable sidebar (Escape on keydown from 11.15), container-fluid on outermost full-width grids, snippet-call renames. Kept: container on fixed-width grids, group box caption rename (Ameristar has none), ped_check_errors version switch (right on 11.15). Table: planning/reviews/spb-135-evidence/notes.txt. research-notes updated. Not rechecked -> SPB-196.
