---
id: SPB-203
title: Connected commit, pull, push and save checked on 11.12.2, 11.15 and 11.17
type: task
status: done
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

- [x] Commit, pull, push and save each run through the shipped scripts with a real change on an 11.12.2 proof copy, with no override
- [x] The same on 11.15 and 11.17, or the ticket says which weren't and why

## Notes


**Close-out (2026-12-19)**
- AC1 (run 2, after Josh signed in in 11.12.2 with Keep me signed in): on spb-190-proof (pid 12868), with the released 2.39.0 scripts, no override and no Sign In box: save of a truly unsaved change (entity Spb203_Run2; .mpr unchanged 15 s; save-app.ps1 "saved … by File > Save All"), commit (6d933ea664, pushed, note yes), pull commit-locally-then-rebase (2c2588e -> 3d4fd39), push (1 commit), fast-forward pull (d8832fb). Bare remote main 0413dbc -> d8832fb (orchestrator confirmed d8832fb). Evidence run2-11.12.2.txt.
- AC2: 11.15.0 run 1 (spb-1115-proof-b): commit, both pulls, push all passed with no Sign In box. 11.17.0 run 2 (spb-049-proof-b, after its sign-in): commit (8a0901b), pull rebase (3d2281d -> ed43cce), push, fast-forward pull (6218ba8) all passed with no Sign In box; bare remote main f950e8e -> ed43cce (orchestrator confirmed). Save not shown on 11.15 or 11.17: every agent write there saves itself, so no truly unsaved change could be made (save-app.ps1 ran; on 11.17 it reports not confirmed with Save All greyed out). Evidence run2-11.17.0.txt, 11.15.0-run.txt, summary.txt.
- Found: the version-control sign-in is kept per Studio Pro version (run 1 met the box on 11.12.2 and 11.17 until Josh signed in in each). studio-box-1 likely needs the 11.12.2 and 11.17 sign-ins too. Bugs filed: SPB-242, SPB-243. All proof copies closed normally (close-app.ps1).

**Run 1 (2026-12-18, studio-box-2, released 2.39.0 scripts, no override)** — evidence planning/reviews/SPB-203-evidence/ (summary.txt first).
- 11.15.0 (spb-1115-proof-b): commit, pull (commit locally then rebase; fast-forward), push and save all passed with no Sign In box. Save did not show a truly unsaved change (writes on 11.15 save themselves).
- 11.12.2 (spb-190-proof): save passed with a truly unsaved change (entity added over MCP, .mpr unchanged after 15 s, save-app.ps1 saved by File > Save All). Commit, pull and push met the version-control Sign In box.
- 11.17.0 (spb-049-proof-b): commit, push and pull met the Sign In box; save-app.ps1 reported not confirmed (Save All greyed out; nothing was unsaved).
- Cause: Studio Pro keeps the version-control sign-in per version; SPB-201's sign-in was made in 11.12.6 only. Needs Josh to sign in with Keep me signed in in 11.12.2 and 11.17.0 on this box, then rerun those two.
- Found: SPB-242 (nested Sign In box not seen during a rebase/pull), SPB-243 (steps reported failed that landed after the cancel).

