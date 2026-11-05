---
id: SPB-164
title: "The mirror's three sizes of check: quick on every change, background at approval, nightly"
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-104]
requested_by: 
---

# SPB-164 — The mirror's three sizes of check: quick on every change, background at approval, nightly

## Context

Split from SPB-104 at its Gate 1 (approved 2026-11-04): m2 on reviews/spb-098-sort.html. Titan Time and WebCoQuote each carry ui/scripts/verify.mjs (494 / 501 lines, differ) with check / gate / nightly paths and the test tiers those paths run (S0-S9, P0-P7); the suite engine has none of them. The tiers must be sorted into engine tests (suite) and project tests (stay). Decided at SPB-104's Gate 1: the nightly run starts as a scheduled job on this machine, off until a project turns it on in its settings (a cloud schedule cannot reach the machine).

## Acceptance criteria

- [ ] A quick check runs on every mirror change (types, the stylesheet pipeline, flows, the fast unit tests, the touched pages against their reference pictures) and must be green
- [ ] A fuller check starts in the background when Josh approves the mirror, and Gate 6 reads its result
- [ ] A nightly run exists, started by a scheduled job on this machine that a project turns on in its settings (off by default)
- [ ] The projects' test tiers are sorted into engine tests (shipped by the suite) and project tests (left with the project), on a page Josh approves
- [ ] Shown working on a proof copy with a mirror, with the evidence in Notes

## Notes
