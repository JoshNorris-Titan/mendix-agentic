---
id: SPB-033
title: "Prove the suite's Studio Pro save on a real unsaved change, and settle whether 11.12.2 writes save themselves"
type: spike
status: cancelled
priority: P2
epic: 
estimate: S
assignee: josh
labels: [suite, studio-pro]
depends_on: []
requested_by: 
---

# SPB-033 — Prove the suite's Studio Pro save on a real unsaved change, and settle whether 11.12.2 writes save themselves


## Context

Split out of SPB-020 (2026-11-17). The suite now saves Studio Pro itself (`save-app.ps1`, 2.9.0), but its live test on
the Titan Time proof copy (11.12.2) found nothing to save: a connection write (`ped_create_module ZZ_SaveTest`) moved
the `.mpr` time at once with no Ctrl+S, and `save-app.ps1` then reported "not confirmed" (exit 2), recorded the
attempt and asked nothing. So the path where Ctrl+S actually saves something is unproven, and 11.12.2 may belong with
11.12.6 and 11.15 in `writesSaveThemselves` (older Titan Time notes said writes waited for Ctrl+S; this run and the
WebCoQuote proof copy say they reach disk). If it's left, 11.12.2 projects get a save attempt after every write that
always reports "not confirmed".

## Acceptance criteria

- [ ] On tt-proof (11.12.2), several write kinds (module, microflow, page) checked for whether each reaches disk with no Ctrl+S; results in tested-limits.
- [ ] If they all save themselves, `writesSaveThemselves` answers true for 11.12.2, released.
- [ ] `save-app.ps1` shown saving a genuinely unsaved change (e.g. a hand edit in Studio Pro), the `.mpr` time moving, evidence in Notes.

## Notes

- Delete `ZZ_SaveTest` from tt-proof in Studio Pro (left by SPB-020's test).

Cancelled 2026-11-17 by Josh.
