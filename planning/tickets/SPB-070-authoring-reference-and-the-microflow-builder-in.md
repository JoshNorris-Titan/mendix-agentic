---
id: SPB-070
title: "Authoring reference and the microflow builder in 11.17's script form"
type: story
status: in-review
priority: P2
epic: SPB-066
estimate: L
assignee: josh
labels: []
depends_on: [SPB-067]
requested_by: 
---

# SPB-070 — Authoring reference and the microflow builder in 11.17's script form

## Context

studio-pro-authoring's chapters and mf-build.mjs are written in the JSON shapes ped_create_document took. On 11.17 they need the Lisp form, read from describe.

## Acceptance criteria

- [x] mf-build builds the 11.17 form for every step kind it supports today; each built flow is created on `throwaway-1117` and passes `mx check`
- [x] studio-pro-authoring's SKILL.md and chapters say how each job is done on 11.17
- [x] model-builder, model-reviewer, mendix-microflow-format, mendix-nanoflows and the lint/pre-commit references name the 11.17 tools

## Notes

### Evidence (2026-12-09)

**How 11.17 takes a new microflow.** Its constructors carry no action, split condition or return value (`(ActionActivity :action …)` → "has no ':action' argument"), a script's bindings don't outlive it, and a retrieve's range and sort are refused on a source built in a script. So `mf-build.mjs --version 11.17.x` (new `scripts/lib/mf-lisp.mjs`) writes up to three scripts, each sent by Claude so the hooks see every write: `create.lisp` (parameters, objects, flows; no positions, Studio Pro lays it out), then `--update` reads the flow read-only and writes `update.lisp` (every action, condition, return value, documentation, roles, then the check), and only when a retrieve has a range or sort, `--update` again writes `finish.lisp` (they go on the source Studio Pro made). `--compare` is refused on 11.17.

**Proven on throwaway-1117** (test entities `ZZ_Item`, `ZZ_Owner`, association, queue `ZZ_Q`, helper `ZZ_Helper` and a stand-in `UnitTesting` module with `ReportStep` and `AssertUsingExpression` added to the copy):
- `ZZ_MfAll`: variable, retrieve by query with range 10/0 and two sort items, by association, first only, count, set, create, change with refresh, commit without events, plain call, queued call with fixed retry (2, 5, Minutes) and exponential retry (4, 2, 60), log with two arguments, two splits (one ending in an end with a return value, one merging), documentation with both quote kinds, role `MyFirstModule.User`. create → "Created MyFirstModule.ZZ_MfAll"; update → 23 × "success"; finish → "success" "success", then "No problems found". A depth-8 read shows `toString($Total)`, `QueueFixedRetry … 2 5 "Minutes"`, `QueueExponentialRetry … 4 2 60 "Seconds"`, `CustomRange … "10" "0"`, `"Descending"`, `"MyFirstModule.User"`, the documentation as sent.
- `ZZ_MfTest`: report, variable, assert → "No problems found".
- `mx check` (11.17.0) on a copy of the checkout with both flows: "The app contains: 0 errors." (An earlier run's one error was my bare `ZZ_MfTry2` probe, a flow created with no objects, since deleted.)

**Docs.** New chapter `reference/studio-pro-11.17.md` (the jobs side by side, traps, microflows); SKILL.md front page and chapter table point at it, with the 11.17 form of find, schema, error check, format and save; `microflows.md`; `tested-limits.md` (*Microflows on 11.17.0*); `model-builder` and `model-reviewer` (11.17 notes, and `lisp_run_script` in both tool lists); `mendix-microflow-format` (not on 11.17), `mendix-nanoflows` (11.17 doesn't reach nanoflows either), `lint-toolkit` SKILL and `validate-project.md`, `pre-commit-check` SKILL, `change-set-and-tests.md`, `docs-and-secrets.md`, and the session-start line.

**Read-only reviewers on 11.17.** Giving `model-reviewer` the script tool lets it read; `guard-reviewers.mjs` now also runs on `lisp_run_script` (anchored matcher) and refuses a review agent's script with any write command. Test: `hooks.test.mjs` "reviewer guard on 11.17".

**Tests.** New `test/mf-lisp.test.mjs` (7 pass), using real 11.17 reads of a small flow (`fixtures/studio-pro-11.17/mf-small.*`) behind a fake connection: the create script, the main update, the finishing pass, the hooks reading each as a write to that flow, `--compare` refused, a mismatched flow refused, string escaping. Whole suite: 613 pass, 1 fail (the pre-existing input-lock listing check for SPB-063's `probe-background.ps1`).

**Not done here:** changing an existing flow on 11.17 (insert + `layout`) is documented from Studio Pro's reference, marked untried.

