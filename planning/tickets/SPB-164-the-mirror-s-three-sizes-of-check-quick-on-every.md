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

**Gate 1 (2026-11-05):** `reviews/spb-164-gate-1.html`. Inventory of both projects' tiers (fresh agent, read-only): selection is by `--project` plus folder lists in each project's `test:check` / `test:gate` / `test:nightly` / `test:nightly-browser` scripts; `vitest.config.ts` is the template's in both; the template ships no `verify.mjs`, none of those scripts, and no `src/pages/index.ts` (imported by several tests). Roughly 70 files are name-swapped twins (ENGINE), about 40 MIXED, the rest PROJECT (mostly Titan Time's P1 ticket tests, S9 pilots). Proposed: ENGINE tests ship and pick their pages from the running app; MIXED stay with the project, split ticketed. Questions: the mixed tests, a red background check at Gate 6, where the nightly result reaches Josh, proof copies. Waiting for approval.

**Gate 1 approved 2026-11-05**, all recommendations: mixed tests stay with their projects (split ticketed); a red background check means Gate 6 names it and the work is not proven until clean; nightly writes a report and the next session in that project mentions a red one; proofs on the `spb-126-proof` copies.

Filed SPB-172 (split the mixed tests). Sort page: `reviews/spb-164-test-sort.html`, waiting for Josh's approval before anything moves.
