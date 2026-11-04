---
id: SPB-125
title: Read jira.board and tests.unitFolder, or drop them from the settings list
type: chore
status: backlog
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

- [ ] 

## Notes

SPB-112 close-out (2026-11-03): SPB-129 will read `tests.unitFolder` (propose a test folder where it is unset), so only `jira.board` may still need dropping.
