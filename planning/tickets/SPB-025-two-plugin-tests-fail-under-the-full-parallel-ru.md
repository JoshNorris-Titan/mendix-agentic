---
id: SPB-025
title: Two plugin tests fail under the full parallel run but pass alone
type: bug
status: backlog
priority: P3
epic: 
estimate: 
assignee: josh
labels: [tests]
depends_on: []
requested_by: 
---

# SPB-025 — Two plugin tests fail under the full parallel run but pass alone

## Context

lint-register.test.mjs (the --command run on an app with no catalog) and open-on-start.test.mjs (launch command quotes the workspace for Bash) failed in agents' full runs three times on 2026-11-16 and passed every time run alone on main (33/33). Likely timing under load. Make them robust or serialise them.

## Acceptance criteria

- [ ] 

## Notes
