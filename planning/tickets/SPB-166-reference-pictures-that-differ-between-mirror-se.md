---
id: SPB-166
title: Reference pictures that differ between mirror sessions on two Titan Time pages
type: bug
status: in-progress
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

- [ ] 

## Notes
