---
id: SPB-284
title: Two suite tests fail only when run from PowerShell — lint-register full-mode run and the open-on-start Bash quoting test
type: bug
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, tests]
depends_on: []
requested_by: 
---

# SPB-284 — Two suite tests fail only when run from PowerShell — lint-register full-mode run and the open-on-start Bash quoting test

## Context

Found in SPB-283 (2026-11-13). `node --test plugins/mendix-agentic/test/*.test.mjs` passes 473/473 from Git Bash, but run from the PowerShell tool two tests fail: lint-register.test.mjs "--command: running exactly what it prints on an app with no catalog gives a full-mode run" (strict-equal mismatch) and open-on-start.test.mjs "the launch command quotes the workspace for Bash: $( ), backticks, $NAME and ' stay as written (review round 2)" (actual shows C:/x/$(echo INJECTED)). Both already failed the same way at c2eb957, before SPB-283, so they are environmental, not a regression. Agents running tests from PowerShell see false failures.

## Acceptance criteria

- [ ] Both tests pass when the suite is run from the PowerShell tool and from Git Bash, or are made shell-independent (they set the environment they need).
- [ ] The cause of each is written in Notes.

## Notes
