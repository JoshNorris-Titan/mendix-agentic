---
id: SPB-235
title: "Session start's MCP ping gives up after 5 minutes while a launch can take 26"
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-235 — Session start's MCP ping gives up after 5 minutes while a launch can take 26

## Context

From the 2.38.0 notes review (2026-12-18). hooks/open-on-start.mjs:154 (the connect text, used at :159 and :170, also when another launch is already running) tells the session to ping every 20 s for up to 5 minutes. Since 2.38.0 (SPB-227) a launch can take up to about 26 minutes (2 min launch lock + up to 15 min lock wait + 4 min MCP + checks). A session can give up on a launch that is still working. Size the ping window from the launch's own budget (launch.lockWaitMinutes), with a test.

## Acceptance criteria

- [ ] 

## Notes
