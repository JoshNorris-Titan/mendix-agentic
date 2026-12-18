---
id: SPB-133
title: "mf-build --compare exits 2, not 1, when it can't connect"
type: bug
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, mf-build]
depends_on: []
requested_by: 
---

# SPB-133 — mf-build --compare exits 2, not 1, when it can't connect

## Context

From the 2.28.0 doc review (2026-12-11): under --compare, connect(port) (mf-build.mjs ~line 380) isn't caught, so with Studio Pro closed node dies on an unhandled rejection with exit 1, the same code as 'compare found differences'. The 11.17 --update path catches its connect (exit 2 CAN'T BUILD). Catch it and exit 2 NO CONNECTION; fix the header's exit-code line.

## Acceptance criteria

- [x] `mf-build --compare` with nothing listening exits 2 with a NO CONNECTION line (test with a closed port)
- [x] The header's exit-code line drops the exception
## Notes
- 2026-12-17 (merged 7a0d0fb, released in 2.35.0): AC1 — `mf-build --compare` on a closed port prints `NO CONNECTION on port …` and exits 2; test in `test/mf-build.test.mjs` fails on 5e0a786 (`SPB-133-evidence/test-old-code.txt`), passes now (`test-new-code.txt`); direct run `closed-port-run.txt`.
- AC2 — mf-build.mjs header lines 70-71 list NO CONNECTION under exit 2. Review: fresh reviewer, met in both rounds.
