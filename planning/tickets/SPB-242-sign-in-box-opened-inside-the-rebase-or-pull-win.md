---
id: SPB-242
title: "Sign In box opened inside the Rebase or Pull window isn't seen"
type: bug
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: [vc, uia]
depends_on: []
requested_by: 
---

# SPB-242 — Sign In box opened inside the Rebase or Pull window isn't seen

## Context

From SPB-203 (2026-12-18, 11.12.2 proof copy). Studio Pro opened its version-control Sign In box inside the Rebase window. ui.ps1 Get-Dialogs (lines 27-33) looks only at Studio Pro's top-level windows and the main window's direct children, so sp-merge.ps1 Finish-Combine (180-188) waited the full 300 s and said the rebase didn't finish, instead of naming the sign-in; the pull loop (288-292) uses the same lookup. Evidence: planning/reviews/SPB-203-evidence/11.12.2-run.txt, 11.12.2-pull-both-ahead-midway.png.

## Acceptance criteria


- [x] The dialog lookup sp-merge.ps1 uses finds a Sign In box opened inside another Studio Pro window (Rebase, Pull, Commit), with a test using a stand-in window nested inside another
- [x] A rebase or pull that meets a nested Sign In box ends promptly with the sign-in message, not a 300 s timeout blamed on the rebase
- [x] tested-limits.md says it; the plugin tests pass

## Notes

**Close-out (2026-12-19)**
- Criterion 1: uia.ps1 Get-InnerWindows (owned windows, or a window named Sign In, a level at a time, 4 levels, one try, at most 5 s hung wait) used by ui.ps1 Get-Dialogs and lib/sign-in-box.ps1; test/nested-sign-in.test.mjs with test/fixtures/nested-wpf-windows.ps1 (Sign In owned by Rebase owned by main): new lookup ["Rebase","Sign In"], old two-level lookup ["Rebase"]; child-form-windows.ps1: Sign In found, the TopLevel=false pane not listed. Evidence SPB-242-evidence/nested-sign-in-test.txt, round2-touched-tests.txt (76/76).
- Criterion 2: Finish-Combine with a nested box fails with "Studio Pro asked to sign in" in about 18 s (test harness nested-sign-in-harness.ps1), not the 300 s rebase timeout; 3000-element dialog look about 40 ms vs 1.6 s for a whole-tree search.
- Criterion 3: tested-limits.md section "The version-control sign-in on 11.12.2, 11.15.0 and 11.17.0"; full suite round2-full-suite.txt (1110/1104/0 fail).
- Known limits: ownership read from 11.12.2 UI tree, not re-checked live; a child-window box not named Sign In is not found.
- Review: two no-context rounds. Round 1 (no High): landed+window left exited 0; "nothing" said for a started step; nested lookup cost (3000 elements 18 ms -> 1.6 s) and inner timeout rethrown; detached HEAD / lost local work / unsettled / open rebase / unreachable server read too firmly; unbounded git calls; a pane listed as a dialog; stale docs row; all fixed in 3aa00d7e. Round 2: a commit reported COMMITTED AND PUSHED with the changes still uncommitted (pull half only); landed exit 0 while a window opened after the last look; a child-window Sign In missed; inner look could add a 300 s hung wait; wording; fixed in ad2b6fbd. Orchestrator re-ran the round-2 probes on ad2b6fbd: p1 now unsure ("a pull, not a commit"); p2 plain landed only when the lib is called without the window re-look, which vc.mjs:173-175 always does (failed look -> landed-open); p3 owned/deep/ownedByMain found, the TopLevel=false child shape in the reviewer stand-in still missed (WPF windows cannot be child windows; recorded as a known limit). Merged bb3126a1; released in mendix-agentic 2.40.0 (dd22e81f). Suites on merged main: 1110 tests, 1104 pass, 0 fail, 6 skipped; starter 17/0; tools 66/0.

