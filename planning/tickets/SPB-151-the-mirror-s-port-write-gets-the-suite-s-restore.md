---
id: SPB-151
title: "The mirror's port write gets the suite's restore point and error gate"
type: bug
status: in-progress
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-151 — The mirror's port write gets the suite's restore point and error gate

## Context

Found in SPB-138 (2026-11-04). `npm run port -- <Page> --apply` writes a page into the live model over the Studio Pro connection from a script, so the suite's hooks keyed on `mcp__mendix__*` tools never see it: no restore point (`before-write.mjs`), no first-write checks (`model-preflight.mjs`), and the error gate doesn't hold the turn for that page (`error-gate.mjs`). The port checks errors itself before and after (`translator/port/port.ts`) and has its own revert, but the safety floor says a restore point is made before every model write. WebCoQuote keeps its own `post-port-remind.sh` (a reminder only) until this ships; Titan Time has nothing. Every project with a mirror is affected.

## Acceptance criteria

- [ ] 

## Notes
