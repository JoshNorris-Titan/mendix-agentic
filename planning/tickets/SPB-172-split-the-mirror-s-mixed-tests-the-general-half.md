---
id: SPB-172
title: "Split the mirror's mixed tests: the general half to the suite, the project's facts stay"
type: story
status: done
priority: P2
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-164]
requested_by: 
---

# SPB-172 — Split the mirror's mixed tests: the general half to the suite, the project's facts stay

## Context

Filed at SPB-164's Gate 1 (approved 2026-11-05). About 40 test files in Titan Time's and WebCoQuote's mirrors mix a general engine check with one app's facts (pinned counts, named pages, app layouts): e.g. P3/documents, P4/census, P4/codegen, S3/layout-widgets, S3/marketplace, S4/data, S4/gates, S4/oracle, S5/app.browser, S5/matrix, S6/design-properties, S6/visibility, S8/combobox, S8/datagrid, S8/filters, S9/render. SPB-164 left them with their projects; the full list is on SPB-164's sort page. Splitting gives Brookfield and Ameristar the general halves.

## Acceptance criteria

- [x] The general halves of Titan Time's and WebCoQuote's mixed mirror tests are suite tests that pick by property and read NOT RUN where an app has nothing suitable
- [x] Each project keeps only its own facts (Titan Time branch merged; WebCoQuote's working tree)
- [x] Proven on all four apps with no new failure
- [x] Shipped in a suite release

## Notes

Closed 2026-11-06: shipped in 1.20.0 (28464ba, review fix 6e254c7; TT branch 206e2fe + a490bb2 merged into Titan Time's ui main as 57401ca). Rollout: Titan Time 2194 passed / 0 fail (codegen 253 of 309 passes on the real mirror); Ameristar 1304 passed / 0 fail; Brookfield only its never-built failures; WebCoQuote only SPB-152's known failures (33, down from 35). Kept-whole tests and gaps filed as SPB-230 to SPB-236.
