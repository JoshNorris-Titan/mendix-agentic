---
id: SPB-113
title: "A MENDIX_MX override for gate-result's mx lookup, and a run.md note on the extra app start for unit tests"
type: task
status: in-review
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-113 — A MENDIX_MX override for gate-result's mx lookup, and a run.md note on the extra app start for unit tests

## Context

Follow-ups from SPB-106 (agent B's report, planning/reviews/orchestration-2026-12-10.md): gate-result.mjs finds mx by itself and only reports when it is missing; a MENDIX_MX environment override would let a machine with a non-standard install point at it. Running the unit tests before a hands-off green also costs an extra app start, which run.md doesn't mention.

## Acceptance criteria

- [x] gate-result.mjs uses `MENDIX_MX` when set (and says so when it points at nothing), with a test
- [x] run.md says a logic change's Gate 5 starts the app for the unit-test run, and roughly what that costs

## Notes
- 2026-12-18 (autonomous session wave 2, released in mendix-agentic 2.36.0): AC1 — `lib/mx-path.mjs` `mxPath()` used through `config.mjs` by every script that runs mx (gate-result, commit, merge, restructure, set-run-config, run-app.ps1): MENDIX_MX wins when set (full path to mx.exe, or a bare name on PATH, .exe/.com only); a missing file, a folder, a relative path or a .cmd/.bat shim is reported plainly (red Gate 5, refused commit, merge refused before it starts). Tests `test/mx-path.test.mjs`, `test/unit-gate.test.mjs` (fail on the old code: `SPB-113-evidence/old-code-fails.txt`, `review-fix.txt`). Orchestrator probe: shim on PATH and full .cmd refused, quoted full path used, blank uses the install folder, relative refused.
- AC2 — `reference/run.md` "What the unit tests cost": they share Gate 5's one app start (40 s, 43 s, 115 s from spb-030/076/086 evidence) plus 6-23 s of tests (spb-086, spb-082), and a fix after they ran means another start.
- Review: three fresh no-context rounds (override only in gate-result; .cmd shims; merge after-the-fact check; unsourced numbers); all fixed.
