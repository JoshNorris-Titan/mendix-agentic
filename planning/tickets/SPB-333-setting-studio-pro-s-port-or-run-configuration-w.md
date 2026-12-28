---
id: SPB-333
title: "Setting Studio Pro's port or run configuration waits when its settings file is busy"
type: bug
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-333 — Setting Studio Pro's port or run configuration waits when its settings file is busy

## Context

Found 2026-12-28 on SPB-311. set-mcp-port.mjs and set-run-config.mjs (skills/autonomous/scripts) open Settings.sqlite with no busy timeout, so if a Studio Pro or the port guard is writing at that moment they stop with 'database is locked' and the launch fails with that line. Read from the code, not seen in a real launch. hold-mcp-port.mjs already waits 2 s. planning/tools/set-mcp-port.mjs has the same line.

## Acceptance criteria

- [ ] All three scripts wait for a busy settings file instead of stopping at once; a test holds the file and shows it
- [ ] When it stays busy, the message says what holds it up and that nothing was changed

## Notes
