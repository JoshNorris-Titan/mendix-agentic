---
id: SPB-109
title: The suite reads the approved project settings and keeps the safety floor
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-109 — The suite reads the approved project settings and keeps the safety floor

## Context

Make the suite read the settings Josh approved in SPB-099 section 2, with their defaults, and hold
the precedence and safety floor from section 3. Decided in SPB-099 (2026-11-03); the record is `reviews/spb-099-proposal.html` and SPB-099's Notes.

## Acceptance criteria

- [ ] Every field in the approved list is read through one shared settings reader, used by the hooks and the hands-off runner alike, with the approved defaults
- [ ] The checkout default is "main" in every reader
- [ ] The workspace backup runs only when `backup.autoPush` is on
- [ ] The naming check applies only the rule set `naming.rules` names, and does nothing without one
- [ ] `workflow.skip` and `workflow.steps` change what the gates do and what they're called, shown on a project that skips the written plan
- [ ] The precedence and the safety floor are written in the suite's core instructions, and no project setting can turn a floor check off except the named ones
- [ ] Tests cover the defaults and an existing-project settings file with nothing new set

## Notes

**Gate 1 approved (Josh, 2026-11-03)**, `reviews/spb-109-gate-1.html`, all three as recommended:
1. This ticket adds `backup.autoPush: true` and the naming rule set to Brookfield's and Ameristar's settings, so nothing changes for them.
2. The shipped shapes win and become the approved ones: `outward.forbid` / `outward.label` (for `wording.hideTooling` / `wording.label`) and `identity.marker` (for `checkoutMarker`).
3. `preflight.enabled: false` stays, as a named exception to the safety floor, and every session there says once that it is off.


From SPB-103 (2026-11-03): suite 1.2.0 already reads `review.pickLevel` ("after the build" | "plan"), `lint.register` (default `docs/lint-register.md`) and `cloud.proofOnDev` (default off), each straight from `.claude/mendix-project.json` in its own skill or script. It also reads `cloud.environments.dev` (default `Development`), a shape this ticket should confirm or change. Move these onto the shared reader. `screenDemo.dir` is still not read anywhere: `cloud-dev-proof` and `screen-demo` both use `Desktop\artifacts\recordings`.

SPB-105 (2026-11-03, suite 1.3.0) added settings the suite now reads: `preflight.enabled` (default true), `preflight.whenBehind` ("stop" | "warn"), `identity.modules`, `identity.marker` ({ path, contains }), `reservedPorts`. Include them in the approved list and its checks. Also: the first-write checks are part of the safety floor (a project can switch them off with `preflight.enabled: false`; decide whether that should be allowed).
