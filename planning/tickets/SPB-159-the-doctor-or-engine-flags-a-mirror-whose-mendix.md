---
id: SPB-159
title: "The doctor or engine flags a mirror whose mendix package differs from the project's Studio Pro version"
type: bug
status: in-review
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-159 — The doctor or engine flags a mirror whose mendix package differs from the project's Studio Pro version

## Context

Found by SPB-139's review (2026-11-04). Brookfield's mirror carried mendix 11.15.0 (copied from Ameristar) on an 11.12.6 app. engine.mjs upgrade never changes a version the project set, so nothing would ever have caught it, and the golden/S2 tests and typecheck would have run against the wrong client. Fixed by hand in Brookfield (mirror ed136a1). Nothing in the suite checks mirror/package.json's mendix against studioProVersion.

## Acceptance criteria

- [x] The engine (status/check/upgrade), session start and workspace doctor warn when the mirror's mendix package differs from studioProVersion, or is a range, or can't be compared
- [x] Warning only, never a refusal; with tests

## Notes

Evidence 2026-11-05: merged 6910afa (bf8c001, review fix 329e319). Tests in mirror-engine.test.mjs (23/23). Read-only: WebCoQuote warned (mirror 11.12.0 vs Studio Pro 11.12.2); Titan Time and Ameristar match (planning/reviews/spb-159-evidence/). WebCoQuote's fix (ui/package.json mendix 11.12.2 + npm install) is a local project change.
