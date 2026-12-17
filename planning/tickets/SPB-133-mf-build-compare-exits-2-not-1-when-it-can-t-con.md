---
id: SPB-133
title: "mf-build --compare exits 2, not 1, when it can't connect"
type: bug
status: in-progress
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

- [ ] `mf-build --compare` with nothing listening exits 2 with a NO CONNECTION line (test with a closed port)
- [ ] The header's exit-code line drops the exception
## Notes
