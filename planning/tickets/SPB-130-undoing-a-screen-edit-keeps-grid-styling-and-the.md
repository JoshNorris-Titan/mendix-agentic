---
id: SPB-130
title: Undoing a screen edit keeps grid styling, and the screen check sees links in text and field actions
type: story
status: in-review
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-112]
requested_by: 
---

# SPB-130 — Undoing a screen edit keeps grid styling, and the screen check sees links in text and field actions

## Context

Split from SPB-112's sort (rows rp1, rp2). page-guard revert does a whole-page root replace, which drops Data grid 2 design properties; Titan's old ledger undid only the touched pointers. page-facts misses attributes inside text-template parameters and on-change/on-enter/on-leave actions and editability conditions. Prove both on the throwaway app.

## Acceptance criteria

- [x] page-guard revert puts back only what changed, at narrow paths (at most one add/remove per list per call; otherwise the owning object; a changed $Type replaces the object; --root for the old whole-page replace)
- [x] The undo restores the page exactly on the throwaway
- [x] Data grid 2 styling: measured on 11.12.6 whether a targeted undo keeps it, and the tool says plainly what Josh must set back by hand
- [x] The screen check reports a lost/changed {1} attribute or source, a changed or lost on-change/enter/leave action, and an editability change
- [x] Proven live; docs and self-test updated

## Notes

Evidence 2026-11-05: merged (ddc0ff1 + review fix 4c2bd4a). Finding: on 11.12.6 every pg_patch_page strips a design property inside a Data grid 2 column's content (no-op, narrow and whole-page writes alike; ids of the grid's property tree regenerate) - so no undo can keep it; revert lists the styling for Josh (planning/reviews/spb-130-evidence/strip-experiments.txt). undo-run.txt: check before SPB-130 found 0, after 3 (BINDING, ACTION, EDITABLE); revert with 2 narrow replaces; page unit identical after. grid-run.txt: single text replace, GRID-STYLE listed. Fresh-context review found multi-op adds/removes on one list (unsafe on 11.12) and a missing hand-set list; fixed. Suite 322/322, self-test 17/17. Follow-up filed: re-run the strip test on 11.15.
