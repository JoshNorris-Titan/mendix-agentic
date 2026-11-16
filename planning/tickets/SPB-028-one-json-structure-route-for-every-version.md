---
id: SPB-028
title: One JSON structure route for every version
type: story
status: in-progress
priority: P1
epic: SPB-026
estimate: M
assignee: josh
labels: [studio-pro, integrations]
depends_on: [SPB-027]
requested_by: 
---


# SPB-028 — One JSON structure route for every version

## Context

Build the one way the suite makes a JSON structure, picked from SPB-027's findings, and use it on every version, 11.15 included (parity rule on SPB-026).

## Acceptance criteria

- [ ] A suite script turns a JSON sample into a JSON structure in Studio Pro's own tree shape and creates it through the model service, on every version (11.15 included; Josh chose one route, 2026-11-16). It refuses samples with null values or empty arrays, which lose their types.
- [ ] It reads the tree back through the model service and refuses on any difference from what it wrote. A change to an existing structure regenerates the tree and lists the fields added and removed.
- [ ] Unit tests cover the generator against the 11.15-derived trees in `planning/reviews/spb-027-evidence/` (S1 and S2 at least, plus nested objects, arrays of values, booleans and dates).
- [ ] Proven live on throwaway (11.12.6), tt-proof (11.12.2) and ameristar-proof (11.15.0): the created structure reads back, and `mx check` on a full copy shows no JSON errors.
- [ ] A workspace without a model service (no `autonomous.modelPort`) gets a clear message saying what to set, never a silent fallback to MCP. The onboarding docs say how to turn it on.
- [ ] `integrations.md` describes this route on every version and drops the interim version note.

## Notes

From SPB-027: on 11.12.x MCP can't create, read, change or error-check a JSON structure (read says "Unknown document type"), so every JSON step there, reads included, goes through the model service, and `mx check` is the error check. The route needs the app opened with a `modelPort`. After an MCP module create, look the module up again for up to 10 s (11.12.2). Studio Pro's tree rules and generator helpers: `tested-limits.md` and `probe-json-structures.mjs`. **Decided (Josh, 2026-11-16): option 1.** Generate the tree and create through the model service on every version, 11.15 included. One path to test and keep right.
