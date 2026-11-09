---
id: SPB-256
title: "open-on-start's session-start launch takes the machine-wide input lock"
type: bug
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, ui]
depends_on: []
requested_by: 
---

# SPB-256 — open-on-start's session-start launch takes the machine-wide input lock

## Context

Found closing SPB-255 (1.25.0, 2026-11-07). SPB-255 made the hands-off Studio Pro scripts take the machine-wide input lock Global\agentic-input shared with studio-agentic, but 1.24.0's session-start open (hooks/open-on-start.mjs --launch, which runs skills/open-studio-pro/scripts/open-studio-pro.ps1 unattended in the background) does not take it, so a session start can launch and focus Studio Pro while studio-agentic's AI Studio driver is clicking. Listed as a known limit in the 1.25.0 CHANGELOG. SPB-255 left open-studio-pro.ps1 out because Josh runs it himself at the keyboard; the background launch is not at the keyboard.

## Acceptance criteria

- [ ] open-on-start.mjs --launch takes Global\agentic-input (input-lock.ps1) before the launcher opens or focuses Studio Pro, and releases it in a finally however the launch ends
- [ ] While another agent holds the lock, the launch opens nothing and the session is told why (a test with a test mutex name)
- [ ] Josh's own /open-studio-pro run at the keyboard is unchanged
- [ ] Shipped as a suite release with a CHANGELOG entry

## Notes
