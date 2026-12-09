---
id: SPB-067
title: "Connection layer speaks 11.17's script tool — find, read, create, update, delete and check errors"
type: story
status: in-review
priority: P1
epic: SPB-066
estimate: L
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-067 — Connection layer speaks 11.17's script tool — find, read, create, update, delete and check errors

## Context

On 11.17 the ped_* tools are gone; every model read and write is a Lisp script to lisp_run_script. The suite's call layer and check-all must pick the route by studioProVersion and keep 11.12/11.15 unchanged.

## Acceptance criteria

- [x] With `studioProVersion` 11.17.x the suite's hooks and scripts use the script tool; 11.12.x and 11.15.x calls are unchanged (plugin tests pass)
- [x] `lib/lisp.mjs` reads a script's top-level commands, tells read-only from writing scripts, and names the documents each write touches; covered by tests
- [x] check-all, find-affected-tests, ds-smoke and the read client work against `throwaway-1117` (outputs in Notes; access-rules moved to SPB-071, it plans security writes)
- [x] app-run runs, checks and stops the app on `throwaway-1117`
- [x] `writesSaveThemselves('11.17.0')` is true and the error-check shape for 11.17 is the script's `check-errors`; tested-limits has an 11.17 section

## Notes

Evidence (2026-12-09, throwaway-1117, MCP 7800):

- Tests: `node --test plugins/mendix-agentic/test/*.test.mjs` → 598 tests, 597 pass; the one failure is
  pre-existing (input-lock REGISTRY lacks SPB-063's probe-background.ps1, failing before this work too).
  New: `test/lisp.test.mjs` (reader, real 11.17 read fixture, check-all against a fake 11.17 connection), 11.17
  cases in `hooks.test.mjs`, `six-gates.test.mjs`, `preflight.test.mjs`.
- check-all live: `CLEAN Constant:MyFirstModule.ZZ_Probe1117`, `ERRORS 1 Constant:MyFirstModule.ZZ_Bad (Check ID 3)
  - [error] Invalid Integer/Long value: 'abc'.`, `UNKNOWN Constant:MyFirstModule.Nope NOT FOUND: there is no
  Constants$Constant named MyFirstModule.Nope`, `CLEAN Microflow:MyFirstModule.MyFirstLogic`.
- app-run live: `--status` → `running=true ... login.html -> 200 (up)`; `--restart` → `STOPPED after 3 s`, `BUILD fresh
  files under deployment/ (25 s after run)`, `RUNNING after 28 s`, `ANSWERS http://localhost:8080/login.html -> 200`.
  With errors in the model: `MODEL ERRORS`, exit 1, no retry.
- Found on the way: 11.17 registers its port as `127.0.0.1:7800:127.0.0.1/MCP/`, which app-identity's parser
  missed (preflight said "nothing is listening"); fixed, live owner of 7800 now pid 3184.
- tested-limits.md has the "Studio Pro 11.17.0" section.
