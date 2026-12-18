---
id: SPB-218
title: "Ameristar Orion X's workspace doctor warns that .claude is inside the checkout on studio-box-2"
type: bug
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-218 — Ameristar Orion X's workspace doctor warns that .claude is inside the checkout on studio-box-2

## Context

From SPB-197 (2026-12-18). Running the workspace doctor (2.34.2 and 2.36.0) in C:\Users\Josh\Mendix\Ameristar Orion X on studio-box-2 exits 1 on a warning that .claude is inside the checkout; spb-1115-proof and spb-1115-proof-b warn the same. It was there before SPB-197. Either the layout is wrong on that box or the warning is.

## Acceptance criteria

- [x] The cause is found (the box's layout or the doctor's check) and written in Notes
- [x] Ameristar Orion X's doctor on studio-box-2 has no .claude-inside-checkout warning, or the ticket says why it is right and what Josh should change

## Notes

2026-12-18, wave 4, shipped in mendix-agentic 2.38.0. Evidence: planning/reviews/SPB-218-evidence/ (cause.txt, box1/box2-checkout-claude.txt, doctor-before/after*.txt, hooks-round3.txt, preflight-round3.txt, probe-guard-round3.txt).
- Cause: the doctor's check, not the box's layout. main\.claude in Ameristar Orion X, spb-1115-proof and spb-1115-proof-b (both boxes) holds only an empty agent-memory\mendix-agentic-model-reviewer\ folder dated 2026-11-11 20:55, made by Claude Code for the model reviewer's `memory: project` when a session ran (or cd'd) into the checkout; git can't commit an empty folder. The guard already kept the reviewer's note out (CLAUDE_PROJECT_DIR was the workspace).
- Fix: in a checkout that is its own git repo, an empty agent folder is an info line naming the risk and remedy (warns in SVN / no repo, and once a file appears); iterative walk (no stack overflow). guard-reviewers refuses a review agent's memory note from the checkout or a folder inside it unless keepInCheckout lists .claude. After: Ameristar Orion X and both proof copies on studio-box-2 show 0 file-check warnings (doctor-after-review.txt).
- Commits b0f8cf6, 2e2d8a0, 3e1cd68; three no-context review rounds; known limits (text path compare, checkout's own settings trusted) in the guard's header and the CHANGELOG. Follow-ups: SPB-233 (session start warns from the checkout), SPB-234 (lisp list-documents).

