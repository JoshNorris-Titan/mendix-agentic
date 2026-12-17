---
id: SPB-203
title: Connected commit, pull, push and save checked on 11.12.2, 11.15 and 11.17
type: task
status: backlog
priority: P3
epic: 
estimate: M
assignee: josh
labels: []
depends_on: [SPB-201, SPB-202]
requested_by: 
---

# SPB-203 — Connected commit, pull, push and save checked on 11.12.2, 11.15 and 11.17

## Context

Split from SPB-190 (2026-12-17). SPB-190's connected check ran on 11.12.6 through a proof copy that cancels the Sign In box (ui-override.ps1), because studio-box-2 has no saved Studio Pro sign-in. On 11.12.2, push and pull worked the same way, the commit was refused by the machine's JDK setting, and a save of a truly unsaved change wasn't shown. 11.15 and 11.17 weren't checked. Needs the sign-in and JDK tickets first.

## Acceptance criteria

- [ ] Commit, pull, push and save each run through the shipped scripts with a real change on an 11.12.2 proof copy, with no override
- [ ] The same on 11.15 and 11.17, or the ticket says which weren't and why
- [ ] 

## Notes
