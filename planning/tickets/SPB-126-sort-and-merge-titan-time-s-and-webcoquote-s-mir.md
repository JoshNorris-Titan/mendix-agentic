---
id: SPB-126
title: "Sort and merge Titan Time's and WebCoQuote's mirror engine changes into the suite"
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-110]
requested_by: 
---

# SPB-126 — Sort and merge Titan Time's and WebCoQuote's mirror engine changes into the suite

## Context

Moved out of SPB-110 at its Gate 1 (Josh, 2026-11-03). About 70 engine files differ in Titan Time's ui/ and 160 in WebCoQuote's ui/ (by a plain diff; against the 1.6.0 engine list, 44 and 143, see Notes) from the suite's mirror engine, in both directions (the template has fixes the projects lack, e.g. the Ameristar list-replace fallback in translator/port/port.ts; the projects have changes the template lacks). Each file needs a call on a sort page Josh approves before anything merges: into the suite, the project's override, or dropped. Until then neither project can switch to the managed engine (SPB-110).

## Acceptance criteria

- [ ] Every engine file that differs in Titan Time's and WebCoQuote's mirrors (`engine.mjs status`) is on a local page, each sorted as into the suite, the project's own (moved to its overrides or own files), or dropped for the suite's, with a reason; Josh approves the page before anything merges
- [ ] The approved changes are in the suite's `mirror/template`, released as a suite version, with the template's own checks green on a proof copy
- [ ] On proof copies of both mirrors, `engine.mjs upgrade` runs with no refusal left, and each mirror's checks are green

## Notes

Numbers against the 1.6.0 engine (`engine.mjs status`, read-only, 2026-11-03): Titan Time `ui/` 44 differ and 4
missing; WebCoQuote `ui/` 143 differ and 5 missing. Ameristar (9) and Brookfield (4) differ too, mostly where
the template is newer, but Ameristar has its own engine changes (proposed enumerations in `src/data/runtime.ts`,
`store.ts`, `src/flows/runtime.ts`; page parameters and fresh holders in `runtime.ts` and `PageDocument.tsx`).
Those two are decided in their own moves (SPB-102), but the same sort page can carry them.

**Gate 1 (2026-11-03):** `reviews/spb-126-gate-1.html`. `engine.mjs status` against suite 1.8.1, read-only: Titan Time `ui/` 44 differ, 4 to add; WebCoQuote `ui/` 143 differ, 5 to add (same as 1.6.0). Both keep their own `mendix` package (11.12.2, 11.12.0; the suite engine is built on 11.15.0). Waiting for approval; questions: Ameristar/Brookfield on the same page, fresh proof copies.
