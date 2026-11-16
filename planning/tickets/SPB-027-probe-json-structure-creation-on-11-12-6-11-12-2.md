---
id: SPB-027
title: Probe JSON structure creation on 11.12.6, 11.12.2 and 11.15
type: spike
status: in-progress
priority: P1
epic: SPB-026
estimate: M
assignee: josh
labels: [studio-pro, integrations]
depends_on: []
requested_by: 
---

# SPB-027 — Probe JSON structure creation on 11.12.6, 11.12.2 and 11.15

## Context

We don't know what goes wrong (if anything) creating a JSON structure over MCP on 11.12.x. This finds out on all three versions, with 11.15 as the control, so SPB-028 builds the right route instead of guessing. 11.15 is probed both ways: what it does that 11.12 can't, and what it lacks.

## Acceptance criteria

- [ ] A probe script (modelled on `probe-access-rules.mjs`) creates the `JSON_Order` sample from `integrations.md` in a `ZZ_` document on throwaway (11.12.6, 7796), tt-proof (11.12.2, 7782) and ameristar-proof (11.15.0, 7790), and reads it back
- [ ] Each run records the call, whether it was accepted, the read-back (is the element tree filled, with names/types/paths), `ped_check_errors`, and `mx check`; raw output under `planning/reviews/spb-027-evidence/`
- [ ] Each version is classed: refused / created with empty elements / created correctly / other, with the error text
- [ ] Also tried on each version: create with an explicit `elements` tree in `documentContent`, and editing the snippet of an existing structure
- [ ] `tested-limits.md` has a row per operation per version; any version that couldn't be reached is recorded with the reason

## Notes

Routes to weigh in SPB-028 if 11.12 fails: explicit element tree, page-editor-style clipboard paste, the `enable-json-structures-for-maia` flag (likely Maia-only), or a Josh hand-off step.
