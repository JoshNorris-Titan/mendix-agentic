---
id: SPB-067
title: "Connection layer speaks 11.17's script tool — find, read, create, update, delete and check errors"
type: story
status: backlog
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

- [ ] With `studioProVersion` 11.17.x the suite's hooks and scripts use the script tool; 11.12.x and 11.15.x calls are unchanged (plugin tests pass)
- [ ] `lib/lisp.mjs` reads a script's top-level commands, tells read-only from writing scripts, and names the documents each write touches; covered by tests
- [ ] check-all, find-affected-tests, access-rules, ds-smoke and the read client work against `throwaway-1117` (outputs in Notes)
- [ ] app-run runs, checks and stops the app on `throwaway-1117`
- [ ] `writesSaveThemselves('11.17.0')` is true and the error-check shape for 11.17 is the script's `check-errors`; tested-limits has an 11.17 section

## Notes
