---
id: SPB-320
title: Try the Sign In box helper where only stand-ins were used
type: spike
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-320 — Try the Sign In box helper where only stand-ins were used

## Context

Left by SPB-306. Untried: Claude Code's own permission prompt before a vc_commit in a live session (`hooks/end-decline.mjs` follows the documentation and is tested by script only); a cancelled sign-in on a real Team Server with no saved sign-in, which may stop the step; a real Crash Report box (none has turned up); and `close-app.ps1` closing one that holds text somebody typed.

## Acceptance criteria

- [ ] A commit allowed in a permission prompt was run live, and a Sign In box it brought up waited for Josh
- [ ] What a cancelled sign-in does on a real Team Server is known and in tested-limits.md
- [ ] close-app.ps1 leaves a Crash Report box that holds typed text, or it is decided that it needn't

## Notes

**Cancelled 2026-12-28 by Josh.** Mostly rare sign-in cases, and part of it needs Josh there. **Trigger to reopen:** a Sign In or Crash Report box holds up a real run.
