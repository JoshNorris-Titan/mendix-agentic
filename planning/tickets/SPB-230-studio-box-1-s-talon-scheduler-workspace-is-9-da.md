---
id: SPB-230
title: "studio-box-1's Talon Scheduler workspace is 9 days behind and has uncommitted changes"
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

# SPB-230 — studio-box-1's Talon Scheduler workspace is 9 days behind and has uncommitted changes

## Context

From SPB-219 (2026-12-18). On studio-box-1, C:\Users\Josh\Mendix\Talon Scheduler is at c6427d5 (2026-12-08), missing 2f990f5 (SPB-148, review port 8812) and later. It has uncommitted changes: .claude/mendix-project.json and settings.json modified, conftest.py untracked. SPB-219 set its reviewPort to 8812 in the working tree only (backup .before-spb-219 beside it). Pulling needs those changes dealt with first, which needs Josh's OK (destructive git in a Mendix workspace). Box 2 is the box Talon is worked on.

## Acceptance criteria


- [x] studio-box-1's Talon Scheduler uncommitted changes are kept on a branch, not discarded
- [x] studio-box-1's Talon Scheduler main matches origin/main (2f990f5, review port 8812) with a clean working tree apart from the SPB-219 backup

## Notes

2026-12-18 (wave 5, Josh approved "save to a branch, then update"). Box 1 can't fetch from GitHub over SSH, so the missing commits came as a git bundle from box 2. The three changed/untracked files were committed to the local branch box1-uncommitted-2026-12-18 (e238ef8, not pushed); main fast-forwarded c6427d5..2f990f5; reviewPort is 8812 from the commit. Only the untracked mendix-project.json.before-spb-219 backup remains. Evidence: planning/reviews/SPB-230-evidence/box1-talon-update.txt.

