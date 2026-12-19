---
id: SPB-241
title: uia-hung test reads its window info file while PowerShell may still be writing it
type: bug
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [tests]
depends_on: []
requested_by: 
---

# SPB-241 — uia-hung test reads its window info file while PowerShell may still be writing it

## Context

plugins/mendix-agentic/test/uia-hung.test.mjs line 24 (wpfWindow) reads w.info as soon as the file exists, while the PowerShell child that writes it may still have it open. Under load (full suite run 2 of SPB-238/239 round 1) this gave EBUSY and the test 'a Find-Uia inside another one's filter waits no longer than the outer search's deadline' failed; the file passes 6/6 alone. Fix: retry the read until it parses, with a deadline.

## Acceptance criteria

- [ ] 

## Notes
