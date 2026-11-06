---
id: SPB-177
title: "Take suite 1.17.0 on the four projects' mirrors (the three sizes of check)"
type: task
status: in-progress
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-164]
requested_by: 
---

# SPB-177 — Take suite 1.17.0 on the four projects' mirrors (the three sizes of check)

## Context

SPB-164 shipped the mirror's three sizes of check and moved 73 project tests into the suite (1.17.0). Each real project's mirror needs the CHANGELOG 1.17.0 upgrade steps, as done on the spb-126-proof copies: engine upgrade taking scripts/verify.mjs and each superseded test by name, delete the support files only those used (WebCoQuote also its own S6/roundtrip, S7/donor, S7/patch-safety, S7/added-keys), cut the runner half out of test/S0/config-and-verify, move the orphan-classes allow list, write test/sizes.json at the old sizes, regenerate widget definitions, then npm run check. Each project decides its unstyled classes (SPB-173). Titan Time and WebCoQuote first (they carry the old runner); Brookfield and Ameristar only gain the scripts and test/sizes.json. Proof: each mirror's npm run check and npm run gate output, their own already-failing tests named (SPB-141, SPB-152, SPB-160).

## Acceptance criteria

- [ ] Titan Time's and WebCoQuote's mirrors are on 1.17.0: the old runner and the moved tests replaced, their own tests listed by size in `test/sizes.json`
- [ ] Brookfield's and Ameristar's mirrors are on 1.17.0 with `test/sizes.json` listing their own tests
- [ ] Each project's unstyled classes decided with Josh (SPB-173) and its widget definitions regenerated
- [ ] Each mirror's `npm run check` and `npm run gate` run, the output in Notes, with any of the project's own already-failing tests named against SPB-141, SPB-152 or SPB-160

## Notes

**Gate 1 (2026-11-05):** `reviews/spb-177-gate-1.html`. Real mirrors: Titan Time `ui/` (engine 1.9.0, remote), WebCoQuote `ui/` (1.10.0, local only), Brookfield `mirror/` (1.10.0, local only), Ameristar `mirror/` (1.10.0, remote); all clean on `main`. Titan Time and WebCoQuote also take `scripts/diff.mjs` (the 1.12.0 step) alongside the 1.17.0 steps. Proposed: unstyled classes allow-listed pointing at SPB-173; commit locally, push after evidence approval; nightly off. Waiting for approval.
