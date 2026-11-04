---
id: SPB-153
title: "Retire WebCoQuote's last four tool copies once the suite covers them"
type: task
status: backlog
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [webcoquote]
depends_on: [SPB-128, SPB-129, SPB-131, SPB-151]
requested_by: 
---

# SPB-153 — Retire WebCoQuote's last four tool copies once the suite covers them

## Context

SPB-138 moved WebCoQuote onto the suite (1.10.0) but kept four of its own tools because the suite couldn't yet do what they do: `.claude\skills\screen-demo` (records the mirror on port 5180; SPB-128), `.claude\skills\pre-commit-check` (11.12, no unit tests, mirror checks; SPB-129), `.claude\hooks\guard-exec.sh` (blocks mxcli and docker model writes; SPB-131) and `.claude\hooks\post-port-remind.sh` (the reminder after `npm run port --apply`; SPB-151). When each ships, WebCoQuote sets the new settings, the copy is removed from its workspace `.claude` (nothing is in `Sales-main`), and `CLAUDE.md` *Layout* and the gates stop naming it. Titan Time's equivalent is SPB-142.

## Acceptance criteria

- [ ] 

## Notes
