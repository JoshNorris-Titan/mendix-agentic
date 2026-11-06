---
id: SPB-175
title: "Mirror template housekeeping from the suite's moved tests"
type: chore
status: in-review
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-175 — Mirror template housekeeping from the suite's moved tests

## Context

Found by SPB-164: (1) the template's starter src/components/composites/definitions.ts and model-props.ts predate the isMetaData flag and newer widget versions, so a new mirror fails test/suite/S8/definitions until regenerated (S8_WRITE_DEFINITIONS=1); (2) the template's package.json lacks @babel/traverse (the S3 popup oracle imports it through @babel/core by a computed name); (3) on an app never built (no deployment/), the golden harness and the component library throw on import, so most suite tests are NOT RUN through guards; decide whether the engine should load without a build; (4) the engine's Atlas layouts reproduce only Atlas Core 4.3.7 on 11.12 (Titan Time is on 4.3.2, Ameristar on 11.15), so those checks are NOT RUN there.

## Acceptance criteria

- [x] npm run generate regenerates the composite widget definitions (new 'widgets' step, --check mode), proven on 11.15 and 11.12
- [x] @babel/traverse is in the template, matching the Babel 8 parser/types
- [x] Apps never built: decision recorded (engine keeps needing a build); follow-up filed (SPB-198)
- [x] Atlas versions: handled by SPB-135

## Notes

Evidence 2026-11-05: merged 6910afa (42f91e1, review fixes 5d94ebc, d6fc125). Widget XML reader moved out of test code to translator/widget-xml.ts. TT 11.12.2 copy: generate --offline widgets step passed, S8 40/40 (planning/reviews/spb-175-evidence/tt-generate-11.12.txt). @babel/traverse ^8.0.5; TT no longer reports a disagreement.
