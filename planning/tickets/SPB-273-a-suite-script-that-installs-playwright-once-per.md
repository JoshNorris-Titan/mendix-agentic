---
id: SPB-273
title: A suite script that installs Playwright once per machine
type: story
status: backlog
priority: P3
epic: SPB-265
estimate: S
assignee: josh
labels: [gates]
depends_on: []
requested_by: 
---

# SPB-273 — A suite script that installs Playwright once per machine

## Context

From 2.0.0 screen demos and Gate 5 pictures load Playwright from %LOCALAPPDATA%\mendix-agentic\playwright; today the NO-PLAYWRIGHT message prints commands to paste. A script would make the install one step (SPB-267 follow-up).

## Acceptance criteria

- [ ] One command installs the pinned Playwright and its Chromium into %LOCALAPPDATA%\mendix-agentic\playwright.
- [ ] The NO-PLAYWRIGHT message names that command.
- [ ] Tested on this machine.

## Notes
