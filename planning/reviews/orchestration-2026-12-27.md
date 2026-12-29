# Clearing 12 tickets: running notes (2026-12-27)

Josh's go (2026-12-27): an autonomous session on SPB-300, 304 to 312, 314 and 315, recommended answers throughout, **one suite release to `release` at the end**.
Starting point: main da98fd50, suite 3.6.0, starter 3.1.2.

**Left alone:** 247/252 (other machines), 263/267/285/287/298 (the Portal session and Josh at the keyboard), 277, 295, 313.

## Builders (each in its own worktree and branch)
| Branch | Tickets | Main files |
|---|---|---|
| spb-300-direct-commit | 300, 305 | lib/direct-vc, commit-outcome, studio-pro-versions; vc.mjs; sp-commit.ps1; after-vc |
| spb-312-combine-boxes | 312, 315, 306 | sp-merge.ps1, save-app.ps1, sign-in-box, close-app/close-save |
| spb-314-generated-files | 314, 307 | autonomous run/start/merge/commit/set-aside/start-record, approvals, run.md |
| spb-304-wrong-app | 304, 309 | vc-connection, after-tool, session-start, mpr-settle, launch.mjs, launch-core.ps1 |
| spb-310-upgrade-tests | 310, 311 | upgrade-studio-pro, upgrade-suite, tests |
| spb-308-version-questions | 308 | tested-limits.md, prove-version, LOOSE_HANDLERS |

Studio Pro and the screen: one at a time, through the scratchpad's `lane.mjs screen` queue. Titan Time's Studio Pro (pid 7184) is never touched.
Then: a fresh no-context review of each branch, fixes, merge, whole test suite, live checks, release, close.

## Log
- **314 + 307 reported** (a20dc162, one commit). 314: all three cases stay as they are, on purpose. Fresh review running. After merging: rebuild research-notes.html.
  Changelog fragment: starting the app in your own session (run-app.ps1, app-run.mjs) no longer blocks start.mjs/merge.mjs: rewritten action files are put back, with copies in
  `.claude/state/autonomous/session-set-aside/`; any other change still stops both; after merge.mjs has put files back, close and reopen Studio Pro before starting the app. The approval page
  and logs no longer say who approved (not known). The unproven note mentions `--unproven`. run.md's plan status passes the hook. 314 unchanged on purpose. Projects: nothing to do.
  Tickets to file: debugger error box makes run-app stop report failure and blocks close-app (11.12.9, once); session-starts/ and session-set-aside/ are never cleaned up.
- **314/307 review, round 1:** 1 high (a staged edit is thrown away by the put-back), 2 medium (an edit during a start, and a regeneration a committed model change needs, are put back), 3 low. 307 criterion 3 not met. Back with
  the same agent; probes in scratchpad `review-314/`, rerun them before merging.
- **314/307 round 1 fixed** (1e63c952): files are put back only when nothing is staged and the change is one Studio Pro is known to make (generated-text.mjs; all 50 files on all 16 versions fit). Live pass on 11.12.9. Second
  fresh review running. Fragment, replacing the first: `start.mjs`/`merge.mjs` no longer stop on action files that starting the app in your own session rewrote; they put them back and keep copies, only then; any other change
  still stops them; if merge.mjs put files back its last message says to close and reopen Studio Pro; an action file rewritten for a model change committed on its own is now part of the ticket's commit. Projects: nothing.
- **312 + 315 + 306 reported** (8e024206, f2402b00, 83946652, d09a1bcf, 24aeebe9). Fresh review running. Touches lib/vc-connection.mjs `handler()` (304's file: small merge). Crash Report box shown on stand-ins only; 312's
  cause: Studio Pro logged "Unable to perform either hidden or inactive command" 3 s after the commit (that this was the update before the rebase is inferred).
  Fragment: a commit whose rebase never begins (seen on 11.18.0) is pulled and pushed through Studio Pro after 20 s, or NOT-COMBINED with what to run, instead of five minutes. `save-app.ps1` gives the command that names and
  clears a document still counted unsaved. A Sign In box a commit or push over the connection brings up is cancelled in seconds and the answer says so. The Crash Report box is closed unsent when the suite opens, saves or
  closes the app. Projects: nothing; signing in once per version with "Keep me signed in" still stops the boxes.
  Tickets to file: revive.mjs may take a Studio Pro whose web page crashed for answering (untested); a cancelled sign-in on a real Team Server with no saved sign-in may stop the step (untried).
- **304 + 309 reported** (11ed7a4d, 7c98d640). Fresh review running. Its first live run asked SPB-307's test app (11.12.9) to close: refused by Studio Pro, nothing lost, script fixed.
  Fragment: every call to the Studio Pro connection, reads too, is refused when another app answers it, with where this app's own Studio Pro is. The launch check sees a port taken on IPv6. Session start warns about a Studio Pro
  connection not named `mendix`. The change list and the review result name a document moved to another folder. A slow write is waited for. The check after a write always answers in its time limit.
  Projects: nothing; if session start names another connection, remove it, or name it `mendix` if it is the only one.
  Tickets to file: 11.13.0 and 11.17.0 don't move to another port when theirs is taken (SPB-260's notes and busy-port.test.mjs say they do); two Studio Pros sharing one port through localhost and 127.0.0.1, untried;
  prove-version's putBackLeft closes an app another run left open without asking whose it is.
- **314/307 review, round 2:** 3 medium, 1 low, no loss without a copy. Back with the same agent for the last round; then I rerun `review-314/` and `review-314b/` myself and merge.
- **312/315/306 review, round 1:** 2 high (a branch switch or changed file during the Pull retry isn't noticed; the "could not be sent" box can be left open), 4 medium, 3 low. Back with the same agent; probes in `review-312/`.
  312 criterion 1 isn't met yet (cause inferred): the orchestrator runs `clash/combine` ten times in a row on 11.18.0 once the builders are done and the box is quiet.
- **304/309 review, round 1:** 1 high ("not known" is kept like "proven", so a wrong app then passes silently), 3 medium, 3 low. No healthy session was found refused. Back with the same agent; probes in `review-304/`.

## SPB-314 / SPB-307: merged to main (2026-12-27, evening)

- Last round: 54ecf0c1. Orchestrator reran the reviewers' probes: `scratchpad/verify314/`. Rewrites alone are put back; every hand edit, staged change, swapped or removed parameter and stale record refuses. 151 of 152 real history pairs recognised (the other is a hand edit in Titan Time). Changed tests: 72 pass, 0 fail.
- The first review's probe had fixtures without Studio Pro's header (all refused, plain rewrite too), so it was rerun with realistic ones (`probe-real.mjs`).
- Full plugin suite: still to run on main.
- Criteria 307 #1 (plan heading) and #3 now met.
- Final changelog fragment: **Generated action files.** `start.mjs` and `merge.mjs` no longer stop on action files that starting the app in your own session rewrote: they put them back and keep copies, only when nothing of the file is staged and it changed only in ways Studio Pro is known to change it. Any other change still stops them. If `merge.mjs` put files back, its last message says to close and reopen Studio Pro before starting the app. On MPR v1, `start.mjs` asks to close Studio Pro first. A hands-off run leaves a rewritten file out of its commit only by the same rule; a file a model change needs, or that somebody edited while the app started, is committed and named. Still committed whole on purpose: every such file on MPR v1, files from a start nobody recorded, your own commits. **Approvals.** The approval page, log and record say when a plan was approved and that who pressed Approve isn't known. The plan's heading "What Josh approved" is now "Summary and acceptance criteria"; older plans still work. Projects: nothing.
- Known limits: edits during a start to JavaScript documentation text or layout alone aren't seen (copy kept); `skip-worktree`/`assume-unchanged` files aren't seen; a rewrite between review and QA makes the review stale; a new kind of rewrite in a later version must be added to `generated-text.mjs`.

## SPB-312 / 315 / 306: fix round 1 done (baedc36a, b88fb866); second fresh review running

- Agent's suite run: 1473 tests, 1464 pass, 7 skipped, 2 screen-demo timing failures that pass alone. Live 11.18.0: stalled commit pulled, rebased, pushed; clash backed out; longest Sign In box 1.4 s.
- Still open: 312 #1 (ten combine runs on 11.18.0, orchestrator's); no real Crash Report box seen (stand-ins only).
- Final fragment: *Gets:* a commit whose rebase never begins (seen once, 11.18.0) is pulled and pushed through Studio Pro after 20 s, not a five-minute wait; if the branch, commits or files changed meanwhile, nothing more is pulled or pushed and it says what is where. A Sign In box a commit or push over the connection brings up is cancelled within seconds, nothing entered, and the answer says so; not when the suite couldn't look first or Claude Code asked for permission first (then it waits for Josh). `save-app.ps1` gives the command that names and clears a document still counted as unsaved. The Crash Report box is closed unsent when the suite opens or closes the app; a save names it and leaves it. *Must do:* nothing; signing in once per version with "Keep me signed in" still stops the boxes.
- Tickets to file: try the permission-prompt hook (`end-decline.mjs`) in a live session; cancelled sign-in on a real Team Server (untried); `revive.mjs` and a crashed web page; `close-app.ps1` could leave a Crash Report box that holds typed text.
- Second review of 312/315/306: 0 high, 1 medium, 2 low-medium, 4 low (probes in scratchpad `review-312b/`). All sent back, last round: a rebase that begins in the gap called "never began"; a nameless window plus another open window given up on; five guards with no test, and no merge case; index lock; Crash Report box when an open fails; two doc points. After it: orchestrator reruns the probes and merges. Criteria: 315 met; 306 #2 and #3 met, #1 on stand-ins; 312 #2 met for rebase, #1 needs the ten runs.

## SPB-304 / 309: fix round 1 done (3c0a3534); second fresh review running

- Agent: 298 of 298 touched tests pass; live 11.12.7 and 11.13.0 on one port: the second app's session refused, the first never.
- Final fragment: **A session is told when its Studio Pro connection is another app's, reads included.** Every connection call checks that the app that answers is this project's. Another app's is refused, saying which Studio Pro has the port and where this app's own one answers. When it can't be told, the call goes on with a note, once a minute per session. A proven answer is kept a minute (up to 10 where Windows is slow), per account's port. Works for a session started in a folder inside the workspace. **Small holes round a model change closed.** Session start names any other connection that leads to a Studio Pro; the wait before a commit, merge or `mx check` covers every write still on its way, up to 20 s after it returned; the check after a write ends inside its hook's time; the launcher's port check sees IPv6-only listeners; the pre-commit check reports changes only in the `.mpr`. Projects: nothing.
- Ticket to file (P3): `lastWrite` in `lib/error-check.mjs` uses the time from before the pre-write checks (read, not reproduced).
- Second review of 304/309: 0 high, 3 medium, 2 low-medium, 8 low (probes in scratchpad `review-304b/`). Sent back, last round: a write still out after 20 s missed; a second checkout in a workspace refused; the time-limit test proves nothing; plus the smaller ones (10 and 11 only if small). After it: orchestrator reruns the probes and merges. Criteria: 304 all met on this machine; 309 all met, limits as found.

## SPB-312 / 315 / 306: merged to main (2026-12-27, 21:45)

- Last round: dfc88109, 16a59c3f. Orchestrator reran the reviewer's checks (scratchpad `verify312/`): on a real repository the looks leave git's index alone and a rebase under way is seen; each of the removed-guard cases now fails a test. Agent: combine-short 64 of 64; related files plus planning/tools 1335 pass, 7 skipped, 1 failed (its own pattern, then fixed: 69 of 69).
- Ten `clash` runs on 11.18.0 started 21:34, from the branch's worktree: `scratchpad/combine10/summary.txt`. Don't remove that worktree until they end.
- Fragment changes: first bullet now "A commit whose rebase or merge never begins (seen once, on 11.18.0) is pulled and pushed through Studio Pro after 20 s, instead of a five-minute wait. One that only begins late is followed to its push. If the branch, commits or files changed meanwhile, nothing more is pulled or pushed, and it says what is where." Crash Report bullet adds "This also happens when the open itself fails."
- Limits: the merge route is proven by test only; no real Crash Report box seen; after an interrupted or blocked call the helper can cancel a box for up to 40 s.

## SPB-308: reported (c948cc1f, 438319b9, c93a6b6b); fresh review running

- All five questions answered from runs. LOOSE_HANDLERS removed; Convert's refusal names the setting to turn off.
- Final fragment: *Gets:* on 11.15.0 and 11.17.0 a translation job, or a job the suite doesn't know, now counts as a change to the app, as on every other version (restore point, whole-app check owed). When Studio Pro offers no Convert because the module is imported, the message says which setting to turn off. On 11.16 Claude makes and changes layouts itself; the scaffold page is for 11.12 to 11.15. Small changes to a page with a Data grid 2 go through `ped_update_document`, which keeps the grid's styling. *Must do:* nothing.
- Tickets to file: starter still asks Josh for Java actions A4-A6 (Claude can, from 11.16); page guard doesn't watch `ped_update_document` on a page; setting a page title whole drops its other languages (11.15.0, 11.16.1); 11.16.0/11.16.1 `ped_delete_document` "Session 'mcp-server' not found", and app.log unreadable on 11.16.1: does any script rely on them; `screen-demo-live.test.mjs` waits on its lock with no visible limit.
- Merged main (312 + 307): 141 of 141 tests where the two branches meet pass.
- SPB-308 review: 0 high, 4 medium, 10 low, mostly claims wider than the runs and older statements that now contradict. Fix round 1 sent. M4 is the orchestrator's: file tickets for the starter's A4-A6 and for the page guard/role check not seeing `ped_update_document` pages, before 308 #2 can be ticked. Changelog must say 3.6.0's "on every version but 11.15.0 and 11.17.0" no longer holds.

## SPB-304 / 309: merged to main (2026-12-27, about 22:25)

- Last round 0e6487a9. Orchestrator reran the reviewer's probes on the merged code (scratchpad `verify304/`): a second checkout passes, a refusal drops every account's kept answer, an unreadable lock is a note, slow writes landing at 26 s after the send are waited for, the cap ends at 60 s and says so. Agent: 394 of 394 touched tests; live 11.12.7 and 11.13.0 again exit 0.
- Final fragment replaces the earlier one: **A session is told when its Studio Pro connection is another app's, reads included.** Every connection call checks that the app that answers is the one in this session's checkout, a second checkout inside the workspace included. Another app's is refused, saying which Studio Pro has the port and where this app's own one answers. When it can't be told, the call goes on with a note, once a minute per session. A proven answer is kept a minute (up to 10 where Windows is slow), per account's port, and a refusal on a port drops it. **Small holes round a model change closed.** Session start names any other connection that leads to a Studio Pro, or is named like one; the wait before a commit, merge or `mx check` covers every write still on its way (20 s after it returned, and the connection's 30 s first if it hasn't), stops after 60 s and says so; the check after a write ends inside its hook's time; refused reads no longer push refused writes out of the record; the launcher's port check sees IPv6-only listeners; the pre-commit check reports changes only in the `.mpr`. Projects: nothing.
- Limits: a lock-file test was flaky twice (cause not proven); a write refused at a permission prompt can use the whole 60 s.

## SPB-310 / 311: reported (7 commits, b4d2c2ad); fresh review running

- 310: all four met by the agent's report. 311 #2 and #3 met; **#1 not met**: full runs 2006/0, 2005/1, third stopped with 1 failure (screen-demo-live "TOO LONG", combine-short "a server that isn't reached"). Screen tests 66 of 66 three times. Orchestrator: three full runs on main on a quiet machine at the end decide #1.
- Final fragment: *Must do:* nothing. *Added:* the check before a Studio Pro upgrade warns when the app's folder or `.mpr` path is too long for the new version. After an upgrade, Claude offers to commit the action files Studio Pro wrote anew, on their own, and leaves out any that lost code. Session start says when only the starter is behind. *Fixed:* the client-certificate warning is gone from 11.17 and 11.18, where Mendix withdrew it, and shows for 11.12.5 and 11.15.0. A small state file several hooks write at once is retried for 5 s, so a hook no longer fails on a busy machine. screen-demo's OLD LIBRARY note sees version folders with a suffix.
- Tickets to file: `screen-demo-live` "TOO LONG" 5 s limit; `combine-short` "a server that isn't reached" on a busy machine; the line-up test should check the cut itself.

## SPB-300 / 305: reported (0772a05a, b4d306c3); fresh review running

- Commits with no window now on for 11.15.0, 11.16.0, 11.16.1, with the suite's own error check in front on all six versions from 11.15.0. Studio Pro itself commits over errors without a word. Real app copy (Ameristar 11.15.0): 14 commits 10.7-23.3 s; the first from a new clone just past 30 s (landed; push sent again).
- Refusal not run live on 11.18.0 by the agent: orchestrator queued `prove-version 11.18.0 --parts faulty` (scratchpad `faulty18/`).
- Final fragment: *Gets:* on 11.15.0, 11.16.0 and 11.16.1 commits and pushes go through Studio Pro with no window, as on 11.17 and 11.18. On all six versions the app is checked for errors before such a commit, and errors refuse it. After a commit or push that ran out of time, the answer says whether it exists and is on the server; the unsaved-changes question and the "could not be sent" box are named and closed. Ignore lines Studio Pro adds for a refused commit are removed again. *Must do:* nothing. The first commit from a new clone can still outlast 30 s: check git, then push; never commit again.
- Tickets to file: `commit.mjs` comments (12, 23, 109) still say 11.17 and "unproven" (fix at merge); clear the unsaved question beforehand (`save-app.ps1 -ForCommit` in the guard); a server hook that refuses a push on 11.17.0, yet the commit reached the bare remote (cause unknown).
- Left on disk by design: `C:/Users/josh52/Mendix/ameristar-1115-proof` and `ameristar-1115-proof-remote.git`.

## SPB-308: merged to main (2026-12-27, late)

- Review fixes 245e48fd; orchestrator checked each point in the diff, the layout file's three JSON blocks parse, preflight 36 of 36.
- Fragment changes: Java actions "11.16.1, 11.17.0 and 11.18.0", app started once before the `.java` exists. Convert on 11.18.0: the message says what was seen and leaves the setting to Josh. Add: the calls for a full layout on 11.16 are in `mendix-layouts` (`reference/full-layout-11.16.md`). Add: `role-visibility.mjs check` doesn't see pages changed with `ped_update_document`; snapshot before, compare after.
- Page guard ticket needs: the after-write hook's matcher, `page-guard revert`, and an extra full page read before each such write.
- Ten combine runs: 5 of 5 so far passed.
- SPB-312 #1 met: ten combine runs in a row passed on 11.18.0, none needing the rescue (`spb-312-evidence/ten-runs-11.18.0.txt`).
- SPB-300/305 review: **1 high** (the suite's own scripts commit and push through whichever Studio Pro answers the port; older hole on 11.17+, new on 11.15/11.16), 6 medium, 6 low (probes in scratchpad `review-300/`). Fix round 1 sent: the agent merges main into its branch first, then fixes. Needs a second fresh review. **Don't release without the high one closed.**
- 11.18.0 `faulty`: 5 pass, 0 fail, 2 not possible (nothing held; no window there). The suite and the guard both refused over an error, live: `spb-300-evidence/runs/11.18.0-faulty-suite.txt`. SPB-300 #2 now live on all six versions (branch before the review fixes).
- SPB-310/311 review: **1 high** (`generated-files.mjs commit` takes a person's edit as Studio Pro's), 6 medium, 6 low (probes in scratchpad `review-310/`). Fix round 1 sent: merge main first, use `generated-text.mjs`' rule, refuse on the wrong branch or mid-merge, tests that hide slowness tightened. Needs a second fresh review. 310 #2 partly met until then; 311 #1 is the orchestrator's three runs on main.

## Follow-up tickets filed (2026-12-27, late)

SPB-316 to SPB-328, from the "Tickets to file" lines above (316 starter Java actions, 317 page guard and `ped_update_document`: these two close 308 #2). Still to file at the end, if not fixed by then: the test ones (screen-demo-live lock and "TOO LONG", combine-short "a server that isn't reached", the line-up test, shared-file lost entries). `commit.mjs` comments are in the SPB-300 fix round.

## SPB-310 / 311: fix round 1 done (3687f45d merge of main, 96ffb9dd, c970cc43, 345c69e2); second fresh review running

- All 13 handled; the line-up test has its old limit back and is said to be unreliable on a busy machine. Live 11.17.0: 50 rewritten, 49 committed, 1 left (lost its default unit); then Studio Pro's debugger error box ended the run (SPB-325, second time).
- Final fragment: *Must do:* nothing. *Added:* the check before a Studio Pro upgrade warns when the path of the app's folder or its `.mpr` is too long for the new version. After an upgrade, Claude offers to commit the action files Studio Pro wrote anew, in a commit of their own: only files in which nothing changed but what Studio Pro is known to change; any that lost code or a comment, have something staged, or may hold somebody's edit are left and named. Session start says when only the starter is behind. *Fixed:* the client-certificate warning is gone from 11.17 and 11.18, where Mendix withdrew it, and shows for 11.12.5 and 11.15.0. A small state file several hooks write at once is waited for up to 2 s, not half a second, within the hooks' time limit; files left by a stopped write are cleaned up. screen-demo's OLD LIBRARY note sees version folders with a suffix.
- Tickets to file: ledger entries lost with several writers (43 of 160 kept); the line-up test's own measure.

## SPB-300 / 305: fix round 1 done (49c29eef merge of main, fc770235, 679e6499, f3a1d0b6); second fresh review running

- The high one: `lib/connection-owner.mjs` proves whose Studio Pro answers before the error check and right before each commit and push; another app refused and named; not known: the Commit window. Live 11.15.0: sharing 6 of 6; a second Studio Pro on the port 6 of 6 (three refusals, nothing moved in either app). Full plugin suite at fc770235: 1960 pass, 2 fail, both then fixed (206 of 206 in the files touched).
- Final fragment: *Gets:* on 11.15.0, 11.16.0 and 11.16.1, commits and pushes go through Studio Pro with no window, as on 11.17 and later. On all six versions from 11.15.0 the app is checked for errors first, because that route commits over them; errors refuse the commit. Before the check, the commit and the push, the suite's scripts prove that this app's own Studio Pro answers on the port: another app's is refused and named; one that can't be proven gives way to the Commit window. After a timeout or a broken connection, the answer says whether the commit exists and is on the server. The unsaved-changes question and the "could not be sent" box are named and closed; one open before is left. Ignore lines Studio Pro adds for a refused commit are removed once no commit can be coming; otherwise they stay and that is said. `mcp-call.mjs` no longer sends `vc_commit` or `vc_push`. *Must do:* nothing. The first commit from a new clone can outlast Studio Pro's 30 s: check git, then push; never commit again.
- Limits: `mcp-call.mjs` (other tools) and probe scripts know only a port; a moment remains between the last proof and the send.
- Second review of 300/305: 0 high, 4 medium, 10 low (probes in scratchpad `review-300b/`). Last fix round sent. Must be closed before release: Claude's own vc_push isn't proven; a garbled answer after the send is called a refusal ("commit again") though the commit lands. Then the orchestrator reruns the probes and merges. 300 #3: met except the first commit of a new clone (just over 30 s, documented): decide at closing.
- Second review of 310/311: the one "high" is 311 #1 (three full runs; the orchestrator's); 1 medium (a hand-written comment above a JavaScript function committed away unnamed), 1 low-medium (an unreadable ledger written back empty), 7 low (probes in scratchpad `review-310b/`). Last fix round sent. 310: all met apart from the comment promise. Then probes rerun by the orchestrator, merge.

## SPB-310 / 311: merged to main (2026-12-28)

- Last round 30fc5b75, 47c63ec5, b8481369. Orchestrator reran both reviewers' probes on it (scratchpad `verify310/`): hand edits left and named, a lost comment above a JavaScript function named under GONE, wrong states refused, a held ledger never written over. Agent: 445 of 445 related tests.
- Fragment changes. Added, instead of the sentence on which files go in: "Only files in which nothing changed but what Studio Pro is known to change go in; any that lost code or another comment, have something staged, or may hold somebody's edit are left and named. The documentation above a JavaScript action's function is replaced by the model's; every line lost there is named, except `@param` and `@returns` lines. Anything a git hook adds to the commit is named too. An app in a folder inside its checkout isn't handled, and it says so." Fixed, add: "When another program holds the list of documents that still owe an error check, it is no longer taken for empty and written back empty: the documents stay owed, and Claude is told the list couldn't be read. A damaged list is kept aside, and the whole app then owes a check."
- To file: a write made while the ledger is held isn't recorded, and several writers lose entries (43 of 160 kept): one ticket. The line-up test's own measure.
- **311 #1: three full runs on main, after 300/305 is merged.**

## SPB-300 / 305: merged to main (2026-12-28). All 12 are in main.

- Last round f222d191, 966dcab8: full plugin suite 1971 pass, 0 fail; live 11.15.0 `sharing` 6 of 6 (Claude's own route included), `together` 6 of 6 (four refusals). Orchestrator reran p1 to p3 on the merged code (scratchpad `verify300/`): broken answers say "may still land", an unproven push is denied.
- The final fragment is in the agent's last report; it goes into the changelog now. Next: version, changelog, three full runs, review of the notes, release.

## Release 3.7.0 in progress (2026-12-28)

- Lock taken (`.claude/state/release.lock`), version and notes at 943b8d3b. Notes reviewed by a fresh reviewer: 1 high, 7 medium, the rest low, all in the notes or two docs (no time limit named for `vc.mjs commit`; tested-limits' old line on the sign-in box). All corrected. Its one possible code fault (the guard's times add up to 125 s) isn't one: only the earlier checks can go 20 s over; the last look goes 8 s over at most, 113 s.
- Full runs: `full37/run.sh` in the scratchpad, summary in `full37/summary.txt`: planning/tools exit 0, starter exit 0, then the plugin's tests three times. Run 1 began before the words were corrected (no code changed since), runs 2 and 3 on the final text.
- Then: push main, move `release`, push the tag last, `release-lock.mjs end`, close the 12 tickets.
- **First three full runs: 1985 pass, the same 4 failures each time**, all in tests, from the merges: `combine-short` lost its `http` import (one branch dropped it, another's new tests need it), and `shared-file.mjs` (asks whether a process exists, signal 0) wasn't on `input-lock`'s list. Both fixed, no shipped code changed; the two files 87 of 87. Three more full runs, with the tools' and starter's tests running beside them all the time (311 #1): `full37b/` in the scratchpad. **Release only when they pass.**
- **Second three full runs, busy all the time (125 rounds of the other tests beside them, all exit 0):** run 1 and 2: 1989 pass, 0 fail; run 3: 1988 pass, 1 fail, a race in `screen-helpers.test.mjs` itself (it looked whether the lock was free after starting the program that takes it). Fixed in the test, 20 of 20 under load. The 7 skipped page tests pass with the recorder's Playwright (`NODE_PATH`): 30 of 30. No shipped file changed after 0f1ec4ab, so 3.7.0 goes out. 311 #1 (three in a row) needs three more runs before it closes.

## 3.7.0 released (2026-12-28), 11 tickets closed

- `main`, `release` and the tag `mendix-agentic--v3.7.0` are at 0996f261. Closed: 300, 304 to 310, 312, 314, 315, each with its evidence in its Notes. Filed: SPB-329 (lost ledger entries), 330 (line-up test), 331 (a real Crash Report box), 332 (page tests in every full run). The six worktrees and branches are removed.
- **Open: SPB-311 #1.** Three full runs in a row on 0996f261 with another job beside them are running: scratchpad `full37c/summary.txt`. All pass: write the evidence, tick, close. A failure: look at it, fix or say so.

## 2026-12-28: leftovers deleted (Josh's yes)

Looked at each first: no unsaved or unpushed work, none open, all six branches fully in main. Deleted:
- In `C:\Users\josh52\Mendix`: `throwaway-11.17.1-before-262`, `throwaway-11.17.1-remote.git-before-262`, `talon-1118-proof`, `talon-1118-proof-remote.git`, `ameristar-1115-proof`, `ameristar-1115-proof-remote.git`.
- The empty folder `.claude\worktrees\agent-a8b1916abde17d2e6`.
- Branches `release-portal-3.4.0`, `spb-281-hooks`, `spb-281-safer-yes`, `spb-288-portal-small`, `worktree-agent-a287a0a17a49f4272`, `worktree-agent-ab98973cb60a6b03f`.
- Mendix CLI 0.9.0-beta (`%LOCALAPPDATA%\mendix-cli`). Its entry on the user's PATH is still there and points at nothing.

SPB-311, three full runs: run 1 1989 pass, 0 fail, 7 skipped (08:02 to 09:31, 0996f261). Run 2 started 09:31.

SPB-311, run 2: 1988 pass, 1 fail (`side-by-side.test.mjs`, "the port guard puts the port back, through a busy database"). The test read the settings file without waiting while the guard was writing ("database is locked"). Fixed in the test (it waits up to 5 s); 24 of 24 under load. Run 3 stopped, since it started before the fix; the count of three starts again (`full37d`).

SPB-311, second set (`full37d`, port guard test fixed): run 1 (11:10 to 12:47) and run 2 (12:47 to 14:38) each 1988 pass, 1 fail, 7 skipped: only the screen-demo line-up test, both "recorded under load" (off by 0.193 s and 0.094 s, limit 0.05 s). Its own comments call it unreliable on a busy machine, and it took 59 minutes of each run, waiting for quiet included. That is SPB-330's reopening trigger. Run 3 stopped at 15:39 to free the screen queue and main for the 2026-12-28 session. No full runs from here until Josh answers on SPB-330.

2026-12-29: Josh dropped SPB-311 and SPB-330 for now. 311 is back in the backlog with two of three criteria met; 330 stays cancelled. This session has nothing running.
