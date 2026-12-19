---
id: SPB-243
title: A step reported failed after the Sign In box is cancelled can still land
type: bug
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: [vc]
depends_on: []
requested_by: 
---

# SPB-243 — A step reported failed after the Sign In box is cancelled can still land

## Context

From SPB-203 (2026-12-18). On 11.12.2 and 11.17.0 against a file:// remote, sp-merge.ps1 cancelled the Sign In box and reported that push, or a clean pull, didn't finish, but Studio Pro carried on: the bare remote's main and notes moved (push) and HEAD moved to the server's commit (pull). On 11.17 a held vc_commit and vc_push also landed after the boxes were cancelled. Only 11.12.2's commit, cancelled during Check working copy, truly stopped. A session told 'failed' may retry and push or pull twice. After a cancelled sign-in the result should be read from git (HEAD, the remote's ref) and said as what really happened. Evidence: planning/reviews/SPB-203-evidence/11.12.2-run.txt, 11.17.0-run.txt, summary.txt.

## Acceptance criteria


- [ ] After a cancelled Sign In box, push, pull, rebase and commit report what git shows really happened (HEAD and the remote ref before and after), not a bare failure
- [ ] A step that landed despite the cancel says so plainly (e.g. pushed after the sign-in was cancelled) and is not reported as failed; one that did not land says nothing was done
- [ ] Tests cover landed and not-landed for push and pull; tested-limits.md and scripts.md say it

## Notes
