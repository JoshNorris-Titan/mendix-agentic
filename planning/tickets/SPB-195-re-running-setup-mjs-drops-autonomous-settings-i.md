---
id: SPB-195
title: "Re-running setup.mjs drops autonomous settings it doesn't write"
type: bug
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-195 — Re-running setup.mjs drops autonomous settings it doesn't write

## Context

From SPB-140 (2026-12-17). setup.mjs rebuilds the autonomous block of .claude/mendix-project.json from scratch, so a re-run drops keys it doesn't write, such as reviewLink and runConfiguration. That is why the machine's workspace list is filled by serve.mjs instead of asking projects to re-run setup.

## Acceptance criteria

- [x] A re-run of setup.mjs keeps every autonomous key it doesn't set itself, shown by a test that fails on the old code
- [x] Its own keys are still updated as before
- [x] When setup moves the review port, a reviewLink naming the old port is dropped with a note; one naming another port is kept with a note (tested)

## Notes
- 2026-12-18 (released in mendix-agentic 2.36.0): AC1 — setup.mjs starts the block from what's there and overwrites only its own six keys; test in `test/setup-ids.test.mjs` fails on the old code (`SPB-195-evidence/old-code-fails.txt`). AC2 — the same test changes all six through setup's options. AC3 — a reviewLink naming the old port (with or without a scheme) is dropped with a note when the review port moves; another port's link is kept with a note (tested). Review: three rounds; fixed.
