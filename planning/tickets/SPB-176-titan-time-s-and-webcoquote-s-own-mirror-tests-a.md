---
id: SPB-176
title: "Titan Time's and WebCoQuote's own mirror tests already fail on their proof copies"
type: bug
status: cancelled
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-164]
requested_by: 
---

# SPB-176 — Titan Time's and WebCoQuote's own mirror tests already fail on their proof copies

## Context

Found by SPB-164's quick check on the spb-126-proof copies: 40 of Titan Time's own quick tests (S8/listview 15, S8/gallery 11, S4/oracle 6, S4/action-roles 4, S3/topbar 2, S4/gates 1, S3/layout-widgets 1) and 27 of WebCoQuote's (S3/navigation 9, S4/oracle 8, S5/pages 7, S5/matrix 2, P6/pages 1) fail; the same files fail identically on the 1.16.0 engine (reviews/spb-164-evidence/*-project-failures-on-1.16.0.txt), so they predate SPB-164. They pin app facts (menu items, role tables, captions, unresolved markers) that moved since. Check whether the real projects' mirrors fail the same when each takes 1.17.0; fix the tests or the facts. Until then each project's quick check is red on its own tests, not the suite's.

## Acceptance criteria

- [ ] 

## Notes

Also Ameristar (2026-11-05): `test/poc/poc.test.ts`, which no check ran before SPB-164 listed it at nightly, fails 1 test ("an open-page action with a parameter mapping carries the row's order to the page": expected `[][]` to contain `ord-21391204`) on its proof copy (`reviews/spb-164-evidence/am-nightly.txt`).

Cancelled 2026-11-05 at SPB-164's close-out: a duplicate of SPB-141 (Titan Time), SPB-152 (WebCoQuote) and SPB-160 (Ameristar's POC test); its counts and evidence were added to each.
