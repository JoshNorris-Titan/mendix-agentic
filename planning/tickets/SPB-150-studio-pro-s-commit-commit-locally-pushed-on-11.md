---
id: SPB-150
title: "Studio Pro's Commit > Commit locally pushed on 11.12.6 (Brookfield, 2026-12-11)"
type: bug
status: in-review
priority: P2
epic: 
estimate: S
assignee: josh
labels: [suite, studio-pro]
depends_on: []
requested_by: 
---

# SPB-150 — Studio Pro's Commit > Commit locally pushed on 11.12.6 (Brookfield, 2026-12-11)

## Context
2026-12-11, SPB-091 follow-up: committing Brookfield (11.12.6, remote = Mendix Team Server) "local only" through Studio Pro's
Version Control > Commit. The dialog had only "Commit and Push" plus an unnamed split arrow (no AutomationId); the arrow's
menu held "Commit locally". A script set the message, opened the arrow and chose "Commit locally". Result: commit a1586b6
with message "changes" (not the one set) and origin/main moved to it ("update by push"). The script's log was lost, so which
click pushed is unknown. Josh chose to leave a1586b6 on the Team Server. Evidence: planning/reviews/SPB-091-evidence/brookfield-commit.txt.
Nothing in the suite commits locally through Studio Pro today (sp-commit.ps1 always commits and pushes), but any future
commit-only route must not rely on this menu until it is proven on a copy with a local bare remote.

_Why this exists, and what happens if it isn't done._

## Acceptance criteria
- [x] On a proof copy with a local bare remote (11.12.6), find what "Commit locally" from the split arrow actually does (UI Automation, logged per step), and whether the message box is kept
- [x] Either a commit-only route that is proven not to push (with a test or a recorded proof), or a note in studio-pro-authoring that the suite has no commit-only route through Studio Pro
## Notes
- 2026-12-17 (merged a968449, released in 2.35.0): AC1 — `SPB-150-evidence/` rounds 1-4 (UI driven directly, logged per step on spb-throwaway-b with a local bare remote): Commit locally committed here only (HEAD moved, the bare didn't), and the message was kept exactly, quotes, & and % included; an empty message is refused by Studio Pro.
- AC2 — the commit-only route is `sp-merge.ps1 -Step commit -Local` (used by vc.mjs pull), recorded in tested-limits.md; round 5 ran it through a proof copy that cancels the Sign In box (`SPB-190-evidence/ui-override.ps1`), now said in the doc. Found on the way and fixed: a cancelled sign-in left Studio Pro's windows open; now every sign-in site cancels only the box once a step is under way, names any window left open, never closes a Warning, and never reads as "nothing done" when it can't be sure (`test/sign-in-box-close.test.mjs`, 15 tests, fail on the old code; orchestrator re-ran the window probes).
- Review: three rounds. Follow-ups: SPB-200 (Brookfield's "changes" push), SPB-201 (no saved sign-in on studio-box-2).
