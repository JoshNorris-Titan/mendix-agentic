---
id: SPB-104
title: Port the mirror and styling additions into the suite
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-100, SPB-110]
requested_by: 
---

# SPB-104 — Port the mirror and styling additions into the suite

## Context

Josh chose to port these mirror and styling practices into the suite. Approved on `reviews/spb-098-sort.html` (SPB-098, 2026-11-03); the ids are that page's. Where each practice lives today is in SPB-098's Notes and the project files named there.
They belong with the mirror's machinery, which SPB-100 makes come from one versioned place.

## Acceptance criteria

- [ ] m1 Committed screenshot baselines for every mirror page, and a style change compared only on the pages it reaches
- [x] ~~m2~~ moved to SPB-164 (the mirror's three sizes of check), split at Gate 1
- [ ] m3 The full styling fast lane, starting with which screens a style rule reaches
- [x] ~~m4~~ moved to SPB-151 (the mirror's port write gets the suite's restore point and error gate)
- [ ] m5 Each build hand-off carries a port report: how it ran, warnings, changes that can't be reverted exactly, departures from the approved mirror
- [x] ~~m6~~ moved to SPB-128 (screen demos can record the mirror)
- [ ] Each is shown working on a proof copy with a mirror, with the evidence in Notes

## Notes


SPB-110 close-out (2026-11-03): now startable (the mirror engine is the suite's, `plugins/mendix-agentic/mirror/`), but kept in backlog: these practices come from Titan Time's and WebCoQuote's mirrors, the same files SPB-126 sorts. Ready once SPB-126's sort page is approved, so each port lands on the merged engine.

SPB-112 close-out (2026-11-03): m6 (mirror demo videos at the mirror hand-off) overlaps SPB-128, which gives screen-demo a mirror target. Do m6 there, or after it.

Groomed (2026-11-04, after SPB-163): SPB-126's sort is done, so its ready condition is met. m4 is SPB-151's whole ticket and m6 is now a criterion of SPB-128, so both are struck here. Still an L: its Gate 1 may split m1 to m3 and m5.

**Gate 1 (2026-11-04):** `reviews/spb-104-gate-1.html`. The suite engine already has the reference-picture comparison (`src/app/reference.ts`, `runDiff` with `--reference`, `--reached-by`, `VERDICT-THEME`) plus `blast` and `shot`, but no `diff` script, no `verify.mjs` (check / gate / nightly paths) and none of the test tiers those paths run (the projects carry S0-S9, P0-P7). Proposed: split m2 into its own ticket. Questions: the split, how nightly starts, which proof copies. Waiting for approval.

**Gate 1 approved 2026-11-04**, all recommendations: m2 split into SPB-164 (done next); the nightly run starts as a scheduled job on this machine, off until a project turns it on (recorded on SPB-164); proofs reuse the SPB-126 copies in `C:\Users\Josh\Mendix\spb-126-proof\`.
