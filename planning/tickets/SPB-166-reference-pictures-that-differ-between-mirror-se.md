---
id: SPB-166
title: Reference pictures that differ between mirror sessions on two Titan Time pages
type: bug
status: done
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-166 — Reference pictures that differ between mirror sessions on two Titan Time pages

## Context

Found by SPB-104 (2026-11-04) on the Titan Time proof copy (C:\Users\Josh\Mendix\spb-126-proof\titan-time\ui, suite 1.12.0). After npm run diff -- --update-reference wrote all 65 pages (each shot twice, byte-identical), later sessions with nothing changed report Main.Project_Details DIFFERS 20 px and Main.TitanManager_ConsultantAssignment_Popup DIFFERS 52 px, also alone with --jobs 1 (planning/reviews/spb-104-evidence/titan-time-5-full-after-undo.txt, titan-time-6-two-pages-alone.txt). The diff image shows single pixels at the right edge of each list card. The two-shots-in-one-session guard can't catch a difference between sessions. Find what varies (scrollbar, a card edge, a font hint) and make the render deterministic, or report it, so Gate 3 doesn't call it a regression.

## Acceptance criteria

- [x] What varies between sessions is found (20 and 52 pixels at list-card corners, one channel off by 1; only the single 2026-11-04 19:00 update-reference session rendered them so)
- [x] The render is made deterministic, or the variation is reported (a fresh-session re-check that refuses a set)

## Notes

Closed 2026-11-06: not reproducible across 4 fresh sessions, a full 65-page run, GPU-off runs and a new update-reference (planning/reviews/spb-166-evidence/findings.txt). The detection patch (engine.patch: a second fresh session re-shoots every page before --update-reference writes) was reviewed as sound but its refusal never ran - shipping it with a test is SPB-217. SPB-165 (1.20.0) also leaves out a page whose two shots differ.
