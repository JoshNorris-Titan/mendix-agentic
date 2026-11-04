---
id: SPB-110
title: "The suite installs and locks the mirror's machinery as a managed copy"
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-110 — The suite installs and locks the mirror's machinery as a managed copy

## Context

Josh chose (SPB-099 section 4) a managed copy for the mirror's machinery: the suite holds it, one
command installs or upgrades it in a project's mirror, and a check refuses edits to suite files inside a
project. The project's own content (screens, fixtures, theme, generated flows, baselines, overrides) is never
touched. Decided in SPB-099 (2026-11-03); the record is `reviews/spb-099-proposal.html` and SPB-099's Notes. SPB-098 found Titan Time's copy differing from the template in 28 files and WebCoQuote's in 35.

## Acceptance criteria

- [x] A manifest in the suite says which mirror files are machinery; everything else is project content
- [x] One command installs or upgrades the machinery in a project's mirror and records the suite version and each file's fingerprint
- [x] A check at session start and before the mirror step refuses when a machinery file was edited in the project, and says to send the edit to the suite or move it to the project's overrides
- [x] ~~Titan Time's and WebCoQuote's edits to their machinery are merged into the suite (or moved to their overrides), each with a reason~~ Moved to SPB-126 by Josh at Gate 1 (2026-11-03)
- [x] An upgrade on a proof copy leaves its screens and data untouched and its mirror checks green

## Notes

**Research (2026-11-03), for Gate 1 (`reviews/spb-110-gate-1.html`).** `diff -rq` of the starter's
`scaffold-mirror/template` against each mirror, limited to engine paths (`src/{app,components,data,expr,model,layouts,pages,flows}`,
`translator`, `scripts`, `theme`, `test/{S2,golden}`, root config): Titan Time `ui/` 68 files, WebCoQuote `ui/` 160,
Ameristar `mirror/` 20 (about 12 of them engine rather than project content). SPB-098's 28/35 counted `scripts/` and
`translator/` only. Drift runs both ways: e.g. the template's `translator/port/port.ts` has the Ameristar list-replace
fallback that Titan Time lacks, and Titan Time's still says `titan-mirror/port@1`. File dates are no guide (the split rewrote
the template's mtimes). Brookfield's mirror is `C:\Users\Josh\code\JoshNorris-Titan\Brookfield\mirror`.
