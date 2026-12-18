---
id: SPB-195
title: "Re-running setup.mjs drops autonomous settings it doesn't write"
type: bug
status: in-progress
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

- [ ] A re-run of setup.mjs keeps every autonomous key it doesn't set itself, shown by a test that fails on the old code
- [ ] Its own keys are still updated as before
- [ ] 

## Notes
