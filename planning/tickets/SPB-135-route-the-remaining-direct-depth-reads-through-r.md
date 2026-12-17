---
id: SPB-135
title: Route the remaining direct depth reads through readDocument so they work on 11.12.6
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, authoring]
depends_on: []
requested_by: 
---

# SPB-135 — Route the remaining direct depth reads through readDocument so they work on 11.12.6

## Context

From SPB-056 (2026-12-11): ped_read_document refuses depth on 11.12.6 (a read gives one level below its path). lib/mcp.mjs readDocument now falls back to reading path by path, and mf-build --compare and ds-smoke use it, but other scripts still send depth straight to ped_read_document and are refused on 11.12.6: app-run.mjs, find-affected-tests.mjs (its documents path) and probe-readonly.mjs / probe-writes.mjs. On an 11.12.6 project those break.

## Acceptance criteria

- [ ] No script under `plugins/mendix-agentic` other than `lib/mcp.mjs` sends `depth` straight to `ped_read_document` (grep shown in Notes); `app-run.mjs`, `find-affected-tests.mjs` and `probe-*.mjs` read through `readDocument`
- [ ] A test per changed script with a fake 11.12.6 connection (depth refused, one level per path) passes, and fails on the old script
- [ ] Run read-only on the 11.12.6 throwaway: each changed script reads without a depth refusal; output saved as evidence

## Notes
