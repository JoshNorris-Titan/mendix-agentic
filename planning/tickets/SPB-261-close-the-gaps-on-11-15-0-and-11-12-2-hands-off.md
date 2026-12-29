---
id: SPB-261
title: Close the gaps on 11.15.0 and 11.12.2 — hands-off runs and side by side
type: task
status: done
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

- [x] A hands-off ticket on an 11.15.0 proof copy goes from plan to a pushed ticket branch, and hands-off is on in its row; or the reason it can't is a named limit.
- [x] Two apps open side by side on 11.12.2, each on its own port, and side by side is on in its row; or the reason it can't is a named limit.
- [x] Released, with any other release if one is going out.

## Notes

- 11.15.0 commits through Studio Pro's Commit window: over the connection, the commit waited behind the sign-in box past the 30 s limit (SPB-069, SPB-079).

- From SPB-256 (2026-12-23): on 11.12.2 two test apps opened side by side with `open-app.ps1 -ProveSideBySide`, each on its own port with its own app, and the first still answered after the second closed (`prove-version.mjs 11.12.2 --parts together`). Not yet tried through the suite's own launchers.

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. One ticket with no person on throwaway-11.15.0 went from the plan to a pushed branch, all 10 checks pass; the row has handsOff true. It was the version's test app, not a copy of Ameristar or Talon. planning/reviews/version-runs/11.15.0-hands-off.md
  2. On 11.12.2 the suite's launcher opened a second app beside the first, ports 7820 and 8120, each its own app, and either was closed with the other still answering; the row has sideBySide true. planning/reviews/version-runs/11.12.2-final.md
  3. Tags mendix-agentic--v3.6.0 and remote branch release both at a6cee84f (git ls-remote). CHANGELOG.md 3.6.0 names both.
- What the work showed to be wrong above:
  - Notes: 'Not yet tried through the suite's own launchers'. It has been (version-runs/11.12.2-together.md, 11.12.2-final.md).
  - Notes: 11.15.0's commit over the connection 'waited behind the sign-in box past the 30 s limit'. With the boxes declined it works (sharing/direct, version-runs/11.15.0.md); it stays off for another reason, SPB-300.
  - The ticket's status is still backlog though its work is done.
