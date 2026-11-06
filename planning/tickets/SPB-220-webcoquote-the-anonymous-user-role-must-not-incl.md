---
id: SPB-220
title: "WebCoQuote: the Anonymous user role must not include Administration.Administrator"
type: bug
status: backlog
priority: P0
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-220 — WebCoQuote: the Anonymous user role must not include Administration.Administrator

## Context

From SPB-180 (2026-11-05): WebCoQuote's Anonymous user role (people not signed in) includes Administration.Administrator, which can create, edit and delete accounts, set passwords and open the account pages. Nothing anonymous uses it. The 11.12.2 connection can't read or write project security and mxcli writes are forbidden, so Josh fixes it in Studio Pro: App Security > User roles > Anonymous > untick Administration.Administrator, on a ticket branch, then the client's release path. Check whether production has it.

## Acceptance criteria

- [ ] 

## Notes

Review 2026-11-05: the Anonymous Homepage has a data view on Administration.Account sourced from SUB_Account_GrabCurrentAccount - probably why Administration.Administrator was granted. Removing it without giving Anonymous some other read (or hiding that data view for guests) may raise a security consistency error on that page; plan the fix with that.
