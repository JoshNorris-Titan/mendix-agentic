---
id: SPB-160
title: "Ameristar's POC test for passing an order to the page a button opens fails"
type: bug
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [ameristar]
depends_on: []
requested_by: 
---

# SPB-160 — Ameristar's POC test for passing an order to the page a button opens fails

## Context

Found on SPB-140 (2026-11-04). In Ameristar's mirror, test/poc/poc.test.ts 'POC page actions > an open-page action with a parameter mapping carries the row's order to the page' fails: expected '[][]' to contain 'ord-21391204' (no effect or page shown is recorded). It fails identically on the old 1.1.0 engine and on suite 1.10.0 (spb-140-evidence/proof-tests-before.json, real-tests-after.json), and SPB-126 recorded it failing on the untouched copy too, so it is Ameristar's own: the test's scope or its sample row, not the move. Decide whether to fix the test or retire it with the rest of the POC.

## Acceptance criteria

- [ ] 

## Notes
