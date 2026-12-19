---
id: SPB-243
title: A step reported failed after the Sign In box is cancelled can still land
type: bug
status: done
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


- [x] After a cancelled Sign In box, push, pull, rebase and commit report what git shows really happened (HEAD and the remote ref before and after), not a bare failure
- [x] A step that landed despite the cancel says so plainly (e.g. pushed after the sign-in was cancelled) and is not reported as failed; one that did not land says nothing was done
- [x] Tests cover landed and not-landed for push and pull; tested-limits.md and scripts.md say it

## Notes

**Close-out (2026-12-19)**
- Criterion 1: lib/after-sign-in.mjs (gitView reads refs/heads/<branch> and the server via ls-remote; waitForGit 10 s quiet, ~60 s max; describeAfterSignIn) wired into vc.mjs for commit, push, pull and the pull's local commit; it reports branch and server before/after. Tests test/after-sign-in.test.mjs on temp repos with a local bare remote.
- Criterion 2: outcomes landed (exit 0) / landed-open / half / nothing / unsure (exit 1); a commit counts only if new, on top, and the changed files were taken; "nothing was …" only when the box came before the step began; started-but-nothing-yet says never run it again. Evidence SPB-243-evidence/round1-messages-demo.txt, round2-touched-tests.txt (85/85).
- Criterion 3: tests cover landed and not landed for push and pull (and commit, local commit, rebase/merge open, detached HEAD, server unreadable); tested-limits.md, scripts.md and skills/version-control/SKILL.md updated.
- Known limits: not re-run on a real 11.12.2/11.17 with no saved sign-in; a real Team Server may truly stop a step on cancel.
- Review: two no-context rounds. Round 1 (no High): landed+window left exited 0; "nothing" said for a started step; nested lookup cost (3000 elements 18 ms -> 1.6 s) and inner timeout rethrown; detached HEAD / lost local work / unsettled / open rebase / unreachable server read too firmly; unbounded git calls; a pane listed as a dialog; stale docs row; all fixed in 3aa00d7e. Round 2: a commit reported COMMITTED AND PUSHED with the changes still uncommitted (pull half only); landed exit 0 while a window opened after the last look; a child-window Sign In missed; inner look could add a 300 s hung wait; wording; fixed in ad2b6fbd. Orchestrator re-ran the round-2 probes on ad2b6fbd: p1 now unsure ("a pull, not a commit"); p2 plain landed only when the lib is called without the window re-look, which vc.mjs:173-175 always does (failed look -> landed-open); p3 owned/deep/ownedByMain found, the TopLevel=false child shape in the reviewer stand-in still missed (WPF windows cannot be child windows; recorded as a known limit). Merged bb3126a1; released in mendix-agentic 2.40.0 (dd22e81f). Suites on merged main: 1110 tests, 1104 pass, 0 fail, 6 skipped; starter 17/0; tools 66/0.

