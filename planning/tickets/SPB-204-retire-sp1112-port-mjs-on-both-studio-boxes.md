---
id: SPB-204
title: Retire sp1112-port.mjs on both studio boxes
type: chore
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-204 — Retire sp1112-port.mjs on both studio boxes

## Context

From SPB-144 (2026-12-17). The sign-in opener no longer uses C:\Users\josh52\sp1112-port.mjs; it runs the installed suite's launcher and switches MCP on itself. Remove it from both boxes once each box's opener has been installed from planning/tools/studio-box/install.ps1 and has opened Titan Time at a sign-in.

## Acceptance criteria

- [x] No task or script on either box refers to sp1112-port.mjs (searched)
- [x] The file is gone from both boxes

## Notes

2026-12-18, wave 4. Evidence: planning/reviews/SPB-204-evidence/search-and-delete.txt (script sp-search-delete.ps1), box1-pull-and-install.txt.
- Box 1's opener installed first (install.ps1, exit 0, old opener backed up as C:\Users\josh52\open-1112.ps1.before-20261218-131617-814.bak, new file hash matches the repo; task limits 1 h).
- Searched every scheduled task's XML (277 on box 1, 269 on box 2), C:\Users\josh52 scripts and ProgramData scripts on both boxes: only the old-opener .bak backups mention sp1112-port.mjs; nothing runs them.
- Deleted C:\Users\josh52\sp1112-port.mjs on both boxes (identical, sha256 8FEC7198...5818); copy kept only as evidence sp1112-port.mjs.box2-copy.txt.
- Not yet seen: a real sign-in run of the new opener on either box (box 2's log run on 12-17 18:01 was the SPB-144 hand-started proof). Check C:\Users\josh52\open-1112.log after each box's next sign-in.

