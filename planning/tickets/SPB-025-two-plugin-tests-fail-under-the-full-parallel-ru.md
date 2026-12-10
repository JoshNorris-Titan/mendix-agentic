---
id: SPB-025
title: Two plugin tests fail under the full parallel run but pass alone
type: bug
status: cancelled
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

**Cancelled 2026-12-09 (autonomous session):** duplicate of SPB-048 (cancelled), which covers the same two tests (lint-register "--command ... no catalog", open-on-start "quotes the workspace for Bash"). Every full run since has had 0 failures: 629 pass (spb-074-evidence/node-test-full.txt), 633 (spb-076-evidence/node-test-full.txt), 638 (spb-076-evidence/node-test-full-review-fixes.txt). Reopen with the failing output if either fails again.
