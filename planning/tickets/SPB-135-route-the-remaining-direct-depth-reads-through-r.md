---
id: SPB-135
title: Route the remaining direct depth reads through readDocument so they work on 11.12.6
type: bug
status: in-review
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

- [x] No script under `plugins/mendix-agentic` other than `lib/mcp.mjs` sends `depth` straight to `ped_read_document` (grep shown in Notes); `app-run.mjs`, `find-affected-tests.mjs` and `probe-*.mjs` read through `readDocument`
- [x] A test per changed script with a fake 11.12.6 connection (depth refused, one level per path) passes, and fails on the old script
- [x] Run read-only on the 11.12.6 throwaway: each changed script reads without a depth refusal; output saved as evidence

## Notes
- 2026-12-17 (merged 7a0d0fb, released in 2.35.0): AC1 — `SPB-135-evidence/grep-depth.txt` and the static test in `test/depth-reads.test.mjs` (argument blocks, next-line arguments, quoted keys, Python, PowerShell, .sh): only `lib/mcp.mjs` sends depth; app-run, find-affected-tests and the probes read through readDocument / probeRead.
- AC2 — `test/depth-reads.test.mjs` with a fake 11.12.6 (depth refused, one level per path): passes now, all fail on the old scripts (`test-old-code.txt`, `review-tests-old-code.txt`).
- AC3 — `SPB-135-evidence/live-run-final.txt` on the 11.12.6 throwaway at the final code (d2300ea): every changed read succeeded path by path (navigation, `/entities/0/accessRules`, find-affected-tests found MF_SPB021_Target in 2 bodies). The "DEPTH REFUSED by the connection" lines are the probes recording 11.12.6's refusal before the read that worked; app-run's own read can't run on 11.12.x (NO HANDLER) and project settings / security are "Unknown document type" there, unrelated to depth.
- Review: three rounds (error answers passed on as results, silent 11.17 cap, JSON pointer escaping, path rules, static-test blind spots); fixed. Follow-ups: SPB-198 (timing tests), SPB-199 (close-app for planning apps).
