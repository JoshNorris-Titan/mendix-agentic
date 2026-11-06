---
id: SPB-175
title: "Mirror template housekeeping from the suite's moved tests"
type: chore
status: in-progress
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

- [ ] 

## Notes
