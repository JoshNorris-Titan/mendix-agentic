---
id: SPB-261
title: Close the gaps on 11.15.0 and 11.12.2 — hands-off runs and side by side
type: task
status: backlog
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions]
depends_on: [SPB-256]
requested_by: 
---

# SPB-261 — Close the gaps on 11.15.0 and 11.12.2 — hands-off runs and side by side

## Context

Two proven versions still have a job switched off because nobody proved it: hands-off runs on 11.15.0 (Ameristar Orion X and
Talon Scheduler) and two Studio Pros side by side on 11.12.2 (WebCoQuote and Purchasing).

## Acceptance criteria

- [ ] A hands-off ticket on an 11.15.0 proof copy goes from plan to a pushed ticket branch, and hands-off is on in its row; or the reason it can't is a named limit.
- [ ] Two apps open side by side on 11.12.2, each on its own port, and side by side is on in its row; or the reason it can't is a named limit.
- [ ] Released, with any other release if one is going out.

## Notes

- 11.15.0 commits through Studio Pro's Commit window: over the connection, the commit waited behind the sign-in box past the 30 s limit (SPB-069, SPB-079).

- From SPB-256 (2026-12-23): on 11.12.2 two test apps opened side by side with `open-app.ps1 -ProveSideBySide`, each on its own port with its own app, and the first still answered after the second closed (`prove-version.mjs 11.12.2 --parts together`). Not yet tried through the suite's own launchers.
