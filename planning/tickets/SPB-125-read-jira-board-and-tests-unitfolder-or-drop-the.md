---
id: SPB-125
title: Read jira.board and tests.unitFolder, or drop them from the settings list
type: chore
status: in-review
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-125 — Read jira.board and tests.unitFolder, or drop them from the settings list

## Context

From SPB-109 (2026-11-03). Both are on the approved settings list and the shared reader gives them defaults, but no suite step reads them yet: next-ticket narrows to the board's column with jira.todo, and nothing looks for unit tests by folder. Decide whether a step should use each, or take them off the list.

## Acceptance criteria

- [x] `jira.board` is either read by a step or removed from the settings reader and README - removed (no step read it; next-ticket uses jira.project + jira.todo)
- [x] A project file that still sets `jira.board` gets no settings problem (test)
- [x] `settings.mjs --workspace tt-proof jira` prints no board

## Notes

SPB-112 close-out (2026-11-03): SPB-129 will read `tests.unitFolder` (propose a test folder where it is unset), so only `jira.board` may still need dropping.

SPB-129 (suite 1.14.0, 2026-11-04) settled `tests.unitFolder`: it is read where unit tests are written, and by `find-affected-tests.mjs` and `run-unit-tests.mjs`. Only `jira.board` is left here.

SPB-129 close-out (2026-11-04): the `tests.unitFolder` half is done in suite 1.14.0. `find-affected-tests.mjs`, `run-unit-tests.mjs`, Gate 6 and the pre-commit references now read it. What is left here is `jira.board` only: have a step read it, or take it off the settings list.

Evidence 2026-11-05: merged in 4221e26 (commit dcbbf8e). settings.test.mjs covers default undefined + no problem for a file setting it; planning/reviews/spb-125-evidence/tt-proof-jira.json. tests.unitFolder was handled earlier (see Notes above). Fresh-context review: met. Ships in the wave-1 suite release.
