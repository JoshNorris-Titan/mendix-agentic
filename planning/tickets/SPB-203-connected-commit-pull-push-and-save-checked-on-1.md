---
id: SPB-203
title: Connected commit, pull, push and save checked on 11.12.2, 11.15 and 11.17
type: task
status: in-progress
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

## Notes

**Run 1 (2026-12-18, studio-box-2, released 2.39.0 scripts, no override)** — evidence planning/reviews/SPB-203-evidence/ (summary.txt first).
- 11.15.0 (spb-1115-proof-b): commit, pull (commit locally then rebase; fast-forward), push and save all passed with no Sign In box. Save did not show a truly unsaved change (writes on 11.15 save themselves).
- 11.12.2 (spb-190-proof): save passed with a truly unsaved change (entity added over MCP, .mpr unchanged after 15 s, save-app.ps1 saved by File > Save All). Commit, pull and push met the version-control Sign In box.
- 11.17.0 (spb-049-proof-b): commit, push and pull met the Sign In box; save-app.ps1 reported not confirmed (Save All greyed out; nothing was unsaved).
- Cause: Studio Pro keeps the version-control sign-in per version; SPB-201's sign-in was made in 11.12.6 only. Needs Josh to sign in with Keep me signed in in 11.12.2 and 11.17.0 on this box, then rerun those two.
- Found: SPB-242 (nested Sign In box not seen during a rebase/pull), SPB-243 (steps reported failed that landed after the cancel).

