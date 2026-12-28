---
id: SPB-332
title: "The approval page's browser tests run in every full run"
type: chore
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-332 — The approval page's browser tests run in every full run

## Context

Seven tests in role-pages.test.mjs skip because Node can't find Playwright, though the suite's screen-demo keeps its own copy (playwrightDir in screen-demo/scripts/lib/env.mjs). With NODE_PATH set to that copy's node_modules all 30 pass (2026-12-28). The test should look there itself, so that a full run before a release covers them.

## Acceptance criteria

- [ ] The page tests find the screen-demo's own copy of Playwright without NODE_PATH, and all of them run
- [ ] Where no copy is installed they still skip, with a reason that says so

## Notes
