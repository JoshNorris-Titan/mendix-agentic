---
id: SPB-319
title: Check what relies on deleting documents and reading the app log on 11.16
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

# SPB-319 — Check what relies on deleting documents and reading the app log on 11.16

## Context

Found by SPB-308. On 11.16.0 and 11.16.1 `ped_delete_document` answers "Session 'mcp-server' not found", and on 11.16.1 `/app-logs/app.log` can't be read. Both are in tested-limits.md. Not checked: whether a suite script or skill step relies on either there.

## Acceptance criteria

- [ ] Every use of either in the suite is listed, with what it does on 11.16
- [ ] Each that fails there has a way round, or says plainly that it can't

## Notes

**Cancelled 2026-12-28 by Josh.** It only matters on 11.16.0 and 11.16.1. **Trigger to reopen:** a project moves to one of those.
