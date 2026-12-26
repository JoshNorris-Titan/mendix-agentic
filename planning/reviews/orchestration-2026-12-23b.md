# Clearing the backlog, second session: running notes (2026-12-23, evening)

Josh's answers (20:50): **one release at the end** (don't move `release` before that); **a hands-off run on all 16 versions**.
No project is updated from here. The other session's note is orchestration-2026-12-23.md (Portal).

**Left alone:** SPB-267, 285, 287, 297 (the Portal session 57be864c, waiting for a typed yes on the trial restore), 295 (needs Josh at
the keyboard), 277 (waits for every project on 3.1.0; they are on 2.43.0), 252 (its rest is on machines not reachable from studio-box-2).
The Portal session plans backups as 3.6.0: whoever releases second takes the next number.

## Waves
1. Builders, each in its own worktree: 294 (vc), 292 (nanoflow convert), 293 (first check), 296 + 274 (guards, upgrade), 278 (hands-off run), 262 (release list).
   At the same time, the no-screen parts of prove-version.mjs on the 12 new versions, from worktree .claude/worktrees/spb-257-version-runs
   (branch spb-257-version-runs, commit a3c72c4a), so each version's failures are known early.
2. Screen parts on the new versions; fixes for what fails (257 to 260), 261 side by side; one agent a group.
3. Hands-off run on all 16; table rows; tested-limits; last re-runs on the merged code; release; close.

## Screen
Only one thing drives windows at a time: `node C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/lane.mjs screen <who> -- <command>`; `quiet` is the version runs' own lane. Log: lane.log beside it.
Titan Time's Studio Pro (pid 7184, 11.12.6) is never touched.

## Log
- 22:25: SPB-262 criteria 1 to 3 merged (one review, 0 high; fixes checked). 4 and 5 left; remove the 'to be checked' note on prove-hands-off once 278 is in.
- 296 and 274 built, one review (0 high, 3 medium), fixes under way. Decision: commits, pushes and Portal changes are refused through Monitor (it stops a command at its limit).
- First no-screen runs: 11.18.0 33 pass 11 fail (258's builder has it), 11.16.0 46 pass 4 fail (writes time out).
- SPB-298 (another session) may touch guard-portal: look before merging 296.
- 23:15: SPB-296 and SPB-274 merged. Two reviews (0 high both), then a last round checked by the main session, which found and closed one gap of its own (a printed
  sp-commit launch piped into a shell). To close them: only the release. Still for Josh: `install.ps1` on the studio boxes gets the opener that reads a suffixed version.
- First no-screen runs: 11.17.1 49 pass 2 fail (both timeouts on a loaded box: run again when quiet), 11.13.0 45 pass 1 fail (microflows/steps: real-looking).

## Changelog fragments (one release at the end)

**What a project gets**
- **The shell checks also cover the Monitor tool (SPB-296).** A command Claude runs through Monitor gets the same answer as through Bash, or a stricter one. Version-control
  steps, `git commit` and `git push`, the run's own commit, conversions, Portal changes and `mx` commands not known to only read are refused there, because Monitor's
  time limit could cut them off half way; they run with Bash. Watching a file, a job or a WebSocket works as before.
- **Watching a plan is allowed (SPB-296).** A `while` or `until` loop that only reads a plan passes, from Bash too. Reading Studio Pro's commit scripts is no longer refused.
- **An app with the starter upgrades cleanly (SPB-274).** `3.5.0-c8a6225ef04e` is read as 3.5.0. A starter left behind is moved too, also when the suite is current. When it can't
  be checked or didn't move, the upgrade says so and ends in `REFUSED`. A pre-release of the newest release is moved to the release, and session start says so. A plugin
  newer than its newest release is left alone, never moved back.

**What a project must do**
- Nothing, unless the app has the starter: the upgrade to this release still runs the old script, so it answers `REFUSED: ... installed at <version>-<letters and digits>` one last
  time, though the suite has moved. Run `/reload-plugins`, then the upgrade once more.

## Follow-ups to file
- screen-demo's "OLD LIBRARY" warning ignores suffixed version folders. Session start doesn't say when only the starter is behind.

## 2026-12-24, about 01:00
- No-screen runs on the 12 new versions are done (unchanged code a3c72c4a; results committed on `spb-257-version-runs`, f60d190c).
  No failures: 11.12.3, .4, .5, .7, .8, .9 and 11.14.0. Failures: 11.13.0 (1), 11.16.0 (4), 11.16.1 (1), 11.17.1 (2), 11.18.0 (11).
- 11.16.0 and 11.16.1 both fail design/clean: "No placeholder with the name 'Main' found". Sent to SPB-259's agent. 11.16.1 had none of 11.16.0's timeouts.
- 11.17.1 is being re-run (log `quiet-11.17.1-b.log`).
- Worktrees removed after merging: SPB-262, SPB-296/274, SPB-256. Asked Josh whether to remove eight older merged ones (five agent-* from 2026-12-18, spb-265, spb-266, spb-279); no answer yet.

## 2026-12-24, about 02:00
- **SPB-294 reported** (d2776803, 9b7fab07; evidence `spb-294-evidence/`). Fresh review running. Gap: "Updating the app has failed" never came up live, tested on its recorded words only.
  Changelog fragment: A commit that has to combine with the server's newer work no longer waits five minutes and blames the rebase when Studio Pro stops short. If Studio Pro closes "Rebase complete" without pushing (every 10th commit, while it cleans its git store), the suite pushes with Studio Pro's own Push when that is safe, or says the work is combined here and not pushed. "Updating the app has failed" and the unsaved-changes question are recognised, closed and explained, with the command to run next. An abort that fails on git's lock is pressed again. Projects have nothing to do.
  Ticket to file: on 11.12.6 the unsaved-changes question appears even after `save-app.ps1` (2 of 8 runs); it may count a change to the .mpr that wasn't its own save.
- 11.17.1 re-run: 54 pass, 0 fail. 11.13.0: the proof's own check asked for a retrieve range the version can't set; fixed on `spb-257-version-runs` (46588cb0), re-run queued on the screen lane. It needs a row with `retrieveRange: false`.
- SPB-278's hands-off run passed on 11.12.6 (15.9 min, about $4 at list price); one more run queued after b70f3553.
- **SPB-294 review 1:** 0 high, 1 medium (says "not pushed" when the push landed late or its box wasn't seen; a regression), 6 low. All sent back to the same agent; one more live clash run after the fixes.

## 2026-12-24, about 02:35
- **SPB-278 reported** (7a9525ab, a2b41350, b70f3553, 0a7202ef, 1fcbc478; evidence `spb-278-evidence/`). Hands-off run passes on 11.12.2 (12.7 min), 11.12.6 (15.9), 11.17.0 (14.6); $4 to $4.50 list price each. Fresh review running. After merging, run `prove-version.mjs`'s `running` part once live (shared code moved). No changelog line: planning tools only.
  After a killed run: `prove-hands-off.mjs <version> --restore`. Not yet tried on a version without a row.
  Tickets to file: `run.mjs` and the review page say Josh approved whoever pressed the button; `unprovenNote` tells an `--unproven` proof run that no hands-off run is allowed.
- **For Josh: replace the Mendix access token (`MENDIX_PAT`).** SPB-278's agent printed it into its own transcript while listing environment variables. Searched by value: only that local transcript holds it; not in this repo, its git history since 12-20, the evidence, the scratchpad or the served pages.
- **SPB-292 reported** (9e852b29, ae176824; evidence `spb-292-evidence/`). Fresh review running. Nanoflow part passes on 11.12.2, 11.12.6, 11.15.0 and 11.17.0. Not tried on 11.18.0, nor a hands-off `convert.mjs` run; `private-value.ps1` and `probe-background.ps1` use the changed name reader and weren't re-run live.
  Changelog fragment: **Turning a microflow into a nanoflow, and back, works on Studio Pro 11.17 (SPB-292).** It used to stop with "no App Explorer rows". On 11.17 the flow is found by its own id in the model, so a folder or another flow of the same name is never converted. Earlier versions work as before. A project has nothing to do.
  Ticket to file (P3): on 11.17 the list of places that use a flow isn't read; it says "Studio Pro showed no list" (`Get-UsageRows` in `convert-ui.ps1`, `usages-11.17.0.txt`).
- **SPB-278 review 1:** 1 high (a killed run can leave its child programs going after the app is "put back"), 3 medium (11.12.6's pass was on older code; PASS printed from an old result file; the real failure reason lost when putting back fails), 9 low. All sent back; 11.12.6 and a kill during the running-app phase to be run again. The 16-version runs wait for this.
- **SPB-292 review 1:** 0 high, 1 medium (on 11.17 a flow in a folder or a Marketplace module is refused when many like-named flows push it off the first screen), 3 low, all sent back. No way found to convert the wrong flow.

## 2026-12-24, about 03:00
- **11.13.0:** 48 pass, 0 fail, 7 not possible, without the screen (690b4528). Clean now: 11.12.3, .4, .5, .7, .8, .9, 11.13.0, 11.14.0, 11.17.1. Screen parts wait for the merged code.
- **SPB-294 fixes reported** (2e69d1f8): 1616 of 1623 pass, 7 skipped, 0 fail; live clash run at counter 9 passes and met the original fault. Second fresh review running.
  Changelog fragment (replaces the earlier one): A commit-and-combine that stops short says what Studio Pro did, at once (SPB-294). If "Rebase complete" closes without pushing, the suite sends the work with Studio Pro's own Push, never forced. "Not pushed" is only said when the server confirms it; a push that landed late, without its message, or under a colleague's newer push counts as pushed. "Updating the app has failed" and the unsaved-changes question are recognised and closed, with what to run next. An abort that failed on git's lock is pressed again. Projects have nothing to do.
- **SPB-294 review 2:** 2 high (can say "committed and pushed" when this run made no commit; a server that never answers hangs the step), 3 medium, 5 low. Sent back with one rule for when success may be said, and six live runs on the final commit. After this round I run the reviewer's probes myself before merging.

## 2026-12-24, about 03:25
- **SPB-258 reported** (nine commits, 17e6f114 to eba2ecf8; evidence `spb-258-evidence/`). Fresh review running. 11.18.0: 72 pass, 1 fail (nanoflow Convert on screen, needs SPB-292), 1 not possible, 1 not run; put together from several turns.
  Still to do: one full run on 11.18.0 after SPB-292 is merged; 11.17.0's Marketplace search handler (eba2ecf8) live; criterion with a copy of one real project; `moduleUpdate` and `handsOff` unknown in the row. Touches `hooks/lib.mjs`, `hooks/pre-write.mjs` (296, merged) and `hooks/after-tool.mjs` (293). `core.md` is at its 5,000-character limit.
  Changelog fragment: Studio Pro 11.18.0 is supported: reads, writes, page guard, access rules, error check, commit and push over the connection, and two apps open side by side. On 11.18, nanoflows and rules are made and changed over the connection, with no Convert step. Every connection handler is sorted as a read or a write, and an unknown one is treated as a write. The Studio Pro upgrade check shows a version's known warnings (11.18: client certificates). A project has nothing to do.
  Tickets to file: `vc.mjs` should look in git for the commit when `vc_commit` times out; `check-all.mjs` should retry on "checking is taking longer than usual" and take `Rule:`; the Sign In decliner once left a box for 26 s; Claude started from Studio Pro's own terminal uses the server name `mendix-studio-pro`, which the suite's hooks don't watch; confirm the client-certificate change with Mendix; drop the looser handler treatment on 11.15.0/11.17.0 once their lists are complete; a path-length check in upgrade readiness.
- **SPB-278 fixes reported** (3f484656, 6d0fbaff, 4f67aa62): all 13 done; 11.12.6 passes on the final code (15.8 min); killed while the app was running, then `--restore`: nothing left of 239 processes, app and remote as found. Second fresh review running. The 16-version runs must cover 11.12.2 and 11.17.0 again (how a pass is judged changed).
- **SPB-278 review 2:** 2 high (programs started from Git Bash survive the stop; after a machine restart `--restore` can never finish), 3 medium, 4 low. Nothing found that stops a program the run didn't start. Sent back: use a Windows job object instead of guessing. After this round I run the reviewer's probes myself.
- **SPB-258 review 1:** 0 high, 2 medium (the guide's scripted page change isn't seen by the page guard; the row cites a missing result file), 9 low. Sent back, with a merge of main and a short live check on 11.18.0 and 11.17.0. Mine after merging: full 11.18.0 run, hands-off there, a copy of a real project.

## 2026-12-24, about 04:45
- **SPB-259 reported** (d8a964ff, 4576cb4e, 64edf2cb; evidence `spb-259-evidence/`). Fresh review running. 11.16.0 full run: 69 pass, 1 fail (nanoflow Convert, passes with SPB-292's branch merged in), 1 not possible (snippet), 1 not run. The "Main" placeholder error was the proof's own mistake. The timeouts didn't come back in about 90 more changes; cause inferred, not shown.
  Rows. 11.16.0: documents, filters, savesWrites, sideBySide, accessRules full, returnType string, position xy, retrieveRange true, directCommit false (it only landed because Sign In boxes were declined; needs an EXPLAINED entry as 11.15.0 has), moduleUpdate and handsOff null. 11.16.1: the same, with sideBySide and directCommit null until its screen parts run. **Merge SPB-292 first.**
  Changelog fragment: Studio Pro 11.16's limits are written down. It creates a layout over the connection, but reports an error unless the `Main` placeholder is sent with it, and only an empty layout is proven. It creates Java actions and refuses snippets. A change answered with "Request timed out" may still land, so read it back. A project has nothing to do.
  Ticket to file: prove a full layout and a page using it over the connection on 11.16; if it works, drop the paste step there.
- **SPB-292 fixes reported** (da07fe09, 22a48c0c, 66a23370). Live on 11.17.0: flows in a folder and in a Marketplace module convert both ways among 30 like names; the usage list is read on 11.17 too, so that ticket isn't needed. Nanoflow part passes on 11.17.0 and 11.12.6. Second fresh review running; first in line to merge (259 and 258 need it).
  Changelog fragment (replaces the earlier one): **Turning a microflow into a nanoflow, and back, works on Studio Pro 11.17 (SPB-292).** It used to stop with "no App Explorer rows". On 11.17 the flow is found by its own id in the model, wherever it sits, so a folder or another flow of the same name is never converted. When something else uses the flow, each place is listed, as on earlier versions. Earlier versions work as before. A project has nothing to do.
- **SPB-259 review 1:** 1 high, 5 medium, 8 low, nearly all from counting a change that timed out as a pass if it turned up later (it could record a wrong fact about saving). Sent back: take that out; a timeout fails the check and the part is run again. Layout check to be shown on 11.12.6, 11.15.0 and 11.17.0 too.
- **SPB-292 review 2:** 0 high, 2 medium (on 11.17 an open Find Results can be taken for the App Explorer; the usage list can be from an earlier search), 4 low. Sent back for a last small round with main merged in and the nanoflow part on all four versions. Then I run the reviewer's probes and merge.
- **SPB-293 reported** (b4f9fef7, eb775a4f, 201f2166; evidence `spb-293-evidence/`). Fresh review running. Until its checker first runs after an open, Studio Pro answers clean whatever is wrong (3 s to 85 s and more). Six fresh opens each on 11.15.0 and 11.17.0 pass on the final code. 11.12.x gets only the second ask 5 s later, not tried live. After merging: `prove-version.mjs` once live (session.mjs changed), a line in `research-notes.md`. Same files as 258: `hooks/after-tool.mjs`, `check-all.mjs`.
  Changelog fragment: Just after Studio Pro opens, its error check can say "no errors" before it has looked at the app. The suite no longer believes that first clean answer: it waits until the checker has run and asks again. The first clean check after an open can therefore take from 5 seconds to a minute or more, and later ones are not slowed. A real error is no longer called stale because Studio Pro was reopened and started numbering again. A project has nothing to do.
  Tickets to file: `access-rules.mjs check` believes a clean answer directly just after an open; on 11.15.0 `check-all.mjs` may call the second of two broken documents stale (inferred); a check sent 1 to 1.5 s after a change can answer for the model before it.

## 2026-12-24, about 06:00
- **SPB-259 merged** (67b1d7ab): the late handling is out (checked in the diff), layout check shown on 11.12.6, 11.15.0, 11.16.0 and 11.17.0; `writes,microflows` on 11.16.0 pass on the second try, the first lost its connection when a page inside Studio Pro crashed. Left: table rows, 11.16.1's screen parts, hands-off, release.
  Add to its changelog fragment: If every call to Studio Pro starts timing out, a page inside it may have crashed. Its log says so, and closing and reopening Studio Pro puts it right.
  Ticket to file: when connection calls keep timing out, look for `WebView2 process failed` in Studio Pro's log and tell the person to close and reopen it.
- **SPB-294 second fixes reported** (b5ae6824, 7beca152, d51c082a, cb97ccb3): one place decides what a commit reports, exit 0 only on proof; time limits on server calls. Three live runs at counter 9 and three at 2 pass. I ran all 13 of the reviewer's cases on it: every one right (scratchpad `mine-294/`). Third fresh review running because the code was largely replaced.
  Add to its changelog fragment: A commit now exits 0 only when git proves this run's commit was made, is on the server, and left no file or window behind; otherwise it says what is and isn't so. A server that never answers no longer holds a step.
- **Released bug, confirmed by a probe:** `changedFiles()` in `vc.mjs` and `lib/direct-vc.mjs` trims git's status, so when the first changed file is a tracked, unstaged one its name is misread ("M CLAUDE.md") and the check that keeps agent files out of a commit misses it. To be fixed with SPB-294; needs a changelog line.
- **SPB-293 review 1:** 0 high, 4 medium (a server error to the "has it run" question counts as yes; the first run can be number 2; an app with no problems at all never clears; on 11.15 a real error can read as stale), 9 low. Sent back.
- **SPB-294 review 3:** no false success for a commit any more. 1 high (`vc.mjs branch` on a slow server can move a branch that already exists there), 4 medium (ordinary successes that exit 1: slow server, open merge, a hook that adds to the message; lock files after a killed fetch), 5 low. Sent back as narrow fixes, together with the agent-file check bug. Then I run the three reviewers' cases and merge; no fourth full review unless the code changes shape.
- **SPB-258 fixes reported** (dd1c7906, 875b276f, fcd08433, main merged in at 41fc1b46). Pages changed by a script are kept, compared and can be put back; live on 11.18.0 and 11.17.0. `reads` on 11.17.0 passes. Second fresh review running, mainly on the script reading.
  Add to its changelog fragment: Pages changed by a script on 11.17 and 11.18 are kept, compared and can be put back, as with `pg_patch_page`. A script whose page can't be told is refused. A change to who may open a page is reported.
  Ticket to file: does `ped_update_document` change a page on 11.12 or 11.15? The page guard doesn't watch it.

## 2026-12-24, about 07:50
- **SPB-292 merged locally** (0b507098): each last fix taken out in a scratch copy makes its test fail; whole suite running on main before the push.
  Changelog fragment (replaces the earlier ones): **Turning a microflow into a nanoflow, and back, works on Studio Pro 11.16 and 11.17 (SPB-292).** It used to stop with "no App Explorer rows". There the flow is found by its own id in the model, wherever it sits, so a folder or another flow of the same name is never converted. When something else uses the flow, each place is listed; if the list can't be read for that flow, it says so instead of showing an earlier search's. A project has nothing to do.
- **SPB-278 second fixes reported** (8a07b975, d63eb1f6): a Windows job object holds a run's programs; 11.12.6 passes (12.9 min); kill with a leftover Git Bash script, then `--restore`: script stopped, app and remote as found. Narrow third review of that commit running. After merging: `prove-version.mjs`'s `running` part once live.
- **SPB-258 review 2:** 0 high, 4 medium (page settings the page read doesn't return aren't kept; a delete can go ahead with no copy kept; putting back undoes a later change silently, in the released suite too; restoring a deleted page not shown live), 5 low. Sent back for a last round; then I check and merge.
- **SPB-278 review 3 (job code only):** 0 high, 2 medium (a git lock left by a killed run blocks putting the app back; from a non-elevated terminal Studio Pro is ended hard before its normal close), 4 low. Nothing ended that wasn't the run's and nothing left running in ten kill orders. Sent back for small fixes plus 11.17.0 hands-off and the `running` part live; then I check and merge.

## 2026-12-24, about 09:10
- **Whole suite on main with SPB-292 (0b507098): 1625 pass, 2 fail, 7 skipped** (127 minutes beside the agents' runs); planning tools 98 of 98. (1) Real: `convert-ui.ps1:46` compares a Studio Pro version, which `studio-pro-versions.test.mjs` forbids; fails alone too. Back with SPB-292's agent; its worktree stays until that is merged. (2) `nodeProcesses` timer test: load, passes alone.
  Main with this failure is already on GitHub (the Stop hook pushes every turn); `release` hasn't moved, so no project gets it.
  Lesson: have every agent run `studio-pro-versions.test.mjs` before reporting.
- **SPB-292 finished and merged** (0d74dca1, merge 6b543a0d): the version check is gone, the page itself decides. 113 of 113 related tests on main; live nanoflows part on 11.17.0 and 11.12.6, and the 60-flow scenario on 11.17.0. Hidden or still-loading page only against the stand-in. Whole suite not rerun since; it runs again after the next merges and before the release. Worktree and branch removed.
- **SPB-278 third fixes reported** (aed0ae06, 748544e8): six findings fixed, 16 kill orders, 11.17.0 hands-off passes, `running` part on 11.12.6 passes. I read the lock-file code: only the version's own test app and its bare remote. Not merged yet: the lane log shows five 11.17.0 runs, the first with exit 1, and the report gives one; asked the agent what the others were.
- **SPB-278: the five 11.17.0 runs explained.** The agent's queue script repeated the run by mistake (about $13.69 of allowance). Run 1 parked, runs 2 to 5 passed, all on the same code: starting the app made Studio Pro rewrite 50 generated Marketplace files, which commit.mjs then commits. Every recorded hands-off pass on 11.17.0 and 11.12.6 carried such files and the check compared only the model, so **none of them counts as a clean pass**. Costs were overstated too (phase A counted twice).
  Sent back: start the app and commit the rewritten files before the ticket; fail a run that changes any file beyond the ticket's; right costs; keep every try; no repeats; then 11.17.0 and 11.12.6 once each. Suite side filed: SPB-299-a-ticket-s-commit-leaves-out-source-files-studio (P1). Whether it goes in this release: decide once the running branches are merged, since it touches commit.mjs, which SPB-294 is near.

## 2026-12-24, about 11:10
- **SPB-294 merged** (worktree HEAD 2e33bbf2). My own check: the second reviewer's 13 cases agree with git (hang was cut by the probe's own 60 s); the third reviewer's p1, p2, p6: 20 of 20 ordinary commits exit 0; slow commit, push, pull exit 0; slow branch refuses and the server's T-1 doesn't move. Its suite: 1676 pass, 3 fail (two pass alone, one was SPB-292's version check, fixed). Related tests on main running; worktree stays until they pass.
  Live on 11.12.6: 1 of 2 rounds failed, then both passed with no code change: Studio Pro asked to save a microflow just saved (e1), and "commit has been made, but updating the app has failed" (e2). Cause unknown; both reported truthfully by the suite.
  Changelog, add: Creating a branch can no longer move one that already exists on the server when the server is slow to answer. / A slow server is waited for (up to a minute without a word, asked twice), and no answer is never reported as "the server moved" or "not pushed". / A commit is recognised as this run's when it finishes a merge, amends, gets a line added by a hook, or git logs in another encoding. / A lock file that stops git is named; the suite never deletes it, and its own fetches no longer start git's clean-up. / Fixed: a changed CLAUDE.md or .claude file could slip into a commit when it was the first changed file git listed.
  Ticket to file: the two Studio Pro states of e1 and e2 on 11.12.6 (evidence in spb-294-evidence).
  Next for SPB-299: commit.mjs and vc.mjs are free now.
- **SPB-294 pushed, worktree removed;** 124 of 124 related tests on main. **SPB-299 in progress** (agent a3d62cac43ed38b69).
- **SPB-293 fixes reported** (head 81dab951): new rule, final live run right on 11.12.2, 11.12.6, 11.15.0, 11.17.0; the first 11.12.2 run failed 8 checks (fixed, rerun passed). Only 1 of 18 opens on 11.17.0 had the change sent before the first check run; accepted. Second fresh review running, since the rule was rewritten.
  Changelog fragment (replaces the earlier): After Studio Pro opens, its error check can answer "no errors" before it has looked at the last change. The hooks, `check-all.mjs` and `access-rules.mjs check` now compare such an answer with `mx check` of the saved app until Studio Pro is seen to keep up, and list any errors it finds. Check numbers are kept per Studio Pro, so a reopened one is never called stale, and on 11.15 a repeated number is stale only after a change. On 11.12.2 the app must be saved before a clean check counts just after opening. Nothing to do in a project.
  Costs 10 to 25 s per change until the checker keeps up. Ticket to file: `saveLedger` in hooks/lib.mjs can crash with EPERM when several hooks run at once.
- **SPB-258 merged** (branch b6ec411a). My check: the reviewer's four probes again; deletes with no kept page refused, a later change stops the put-back, ordinary scripts left alone. Its whole suite: 1700 pass, 0 fail. `prove-version.test.mjs` had been broken on main by SPB-294's merge (I hadn't run planning/tools after it): the test now brings its own explained entry; 98 of 98.
  Changelog, add: The page check after a script now covers the page's own settings (name, address, documentation, pop-up size, class, excluded), and `page-guard.mjs revert` puts them back. A renamed page is followed. A page is never deleted by a script unless it was kept first, and `revert` can bring it back in its folder. / Every version: `revert` stops and lists what changed if the page was changed again since; `--over-later-changes` goes on.
  Mine now: full 11.18.0 run on merged code, hands-off there, a proof copy of one real project.
- **SPB-293 review 2:** 2 high (on 11.12 a comparison that caught a wrong answer counts as proof it keeps up; a write that changed nothing makes real errors read as stale), 7 medium, 6 low. Sent back.

## 2026-12-24, about 11:30
- **SPB-278 merged** (256dab1e; branch f266cc03, 05498ec0). `prove-hands-off.mjs <version>`: starts the app once and commits what Studio Pro rewrites, then the ticket; every pushed file is compared; costs counted once; earlier tries listed; no repeats. Clean passes: 11.17.0 (13.8 min, $2.66) and 11.12.6 (9.7 min, $2.80), 3 files each, all the ticket's. Older passes now read "Not a clean pass". 143 of 143 planning-tools tests on main. 11.12.2 needs a clean run: part of the 16.
  The command's new start stage hasn't been killed live. These passes don't cover an app whose generated files are out of date: SPB-299.
  The 16 runs wait for SPB-293 and SPB-299, since both change what a run uses. About $3 each, 10 to 15 min.
- Full 11.18.0 run queued from `spb-257-version-runs` (f335b975); log `full-11.18.0.log` in the scratchpad.
- **Full 11.18.0 run on merged code (f335b975): 73 pass, 1 fail, 1 not possible.** Both clash checks, commit and push, hot parts pass. Fail: `nanoflows/back`, "No 'Convert to microflow' in the context menu". An agent looks at it live (SPB-258c). Then: hands-off on 11.18.0 and a proof copy of a real project.

## 2026-12-24, about 13:25
- **11.13.0 and 11.14.0: every screen check passes** (16 pass, 1 not possible: no compile tool), on f335b975. With the no-screen runs, both have every fact but handsOff. Results `<version>-screen.md` on `spb-257-version-runs`.
- Queued one at a time, on the same code: `--screen-only` for 11.16.1, 11.17.1, 11.12.9, .8, .7, .5, .4, .3 (`screen-<version>.log`, results in `screen-out/` in the scratchpad). 11.17.1 may fail nanoflows/back as 11.18.0 did.
- The eight older worktrees and their branches removed with Josh's yes. Left, not looked at: folder `agent-a8b1916abde17d2e6`, branches release-portal-3.4.0, spb-281-hooks, spb-281-safer-yes, spb-288-portal-small, worktree-agent-a287a0a17a49f4272, worktree-agent-ab98973cb60a6b03f.

## 2026-12-24, about 15:20
- **SPB-293 merged** (b32502d2, branch head 5cc82652). Second round's 15 findings and the ledger EPERM fixed. I reran the reviewer's probes (scratchpad `review-293b/n1a..n3`): none clears a broken document except G, whose fake Studio Pro counts as open about 16 min, so its clean answers are trusted by then. Live, 2 opens each: 11.12.6, 11.12.2, 11.15.0, 11.17.0 all right (`spb-293-evidence/first-check-<v>.txt`); lane.log has the same two batches as the report. Whole suite and planning/tools running on main (`main-293-suite.log`, `main-293-tools.log`); worktree goes once they pass. Known limits: two hooks writing at the same moment can lose one update; a false clean after 5 min on 11.12.6 never happened live, so only a unit test covers it.
- Changelog fragment (293): **A clean error check soon after Studio Pro opens is no longer taken at its word.** Until Studio Pro's checker is shown to keep up, `check-all.mjs` and the hooks compare a clean answer with `mx check` on the saved app and ask again before clearing anything: about 12 to 37 s per change at first, then up to 3 s right after a write. Check numbers are kept per Studio Pro, so one from an earlier open never makes a fresh answer stale; a repeat within one open is reported once per write, its errors shown as possibly old. Errors `mx check` finds in other documents are listed separately (ELSEWHERE). Hooks no longer crash when several write the ledger at once. Projects have nothing to do.
- **Screen checks:** 11.16.1 17 pass, 11.17.1 17 pass, 11.12.9 16 pass and 1 not possible; no failures (b5314909 on `spb-257-version-runs`). 11.17.1 turns a nanoflow back into a microflow, so the missing menu item is so far only seen on 11.18.0. .8, .7, .5, .4, .3 still queued.
- **Main after SPB-293's merge:** plugin suite 1720 pass, 0 fail, 7 skipped; planning/tools 143 of 143. Worktree and branch removed.
- **SPB-258 convert back reported** (708ae3c8, `worktree-agent-a0fd49243180c5dbe`; fresh review running). Mendix still offers "Convert to microflow" on 11.18.0; the suite took a closed menu for one without the command. Another program's window closes the menu (reproduced); which one did it at 18:02Z isn't known. The menu is now opened again, three times at most. nanoflows part 2 of 2 on 11.18.0 and 11.17.0, and 11.18.0 again with a window opened during each convert.
- Fragment (258c): **Turning a microflow into a nanoflow, or back, no longer fails when another window comes in front.** Another program's window closes Studio Pro's right-click menu, and the suite took that for a missing Convert command. It now opens the menu again, three times at most, before anything is pressed. When Studio Pro really doesn't offer Convert, the message lists what the menu did offer. Nothing to do in a project.
- To file: on 11.18.0 an imported Marketplace module's flow (FeedbackModule.ACT_SubmitFeedback) has no Convert in its menu (7 items); say so before clicking, and try with "Imported module" off. convert-ui-search tests open "Stand-in Studio Pro" windows that take the front and can disturb live runs: run them through the screen queue.
- **SPB-258c review:** 0 high, 2 medium (a window that keeps the front ends the retries early and loses the reason; a menu without Convert isn't checked against the row), 8 low. Sent back with doc claims to narrow, and live runs on 11.18.0, 11.12.6 and 11.15.0. Reviewer's probe: scratchpad `review-258c/`.
- convert-ui-search tests go through the screen queue from now on (they open windows that take the front).

## SPB-299 reported (2026-12-24 22:14Z)
Branch `worktree-agent-a3d62cac43ed38b69`, 0c562b05, merges cleanly into main. The queue log matches its live runs. In a fresh review now.
`commit.mjs` puts back the action files Studio Pro rewrote by itself, as its last step before committing, keeps a copy and names them (`SET ASIDE <n>`). Four full hands-off runs passed (two each on 11.12.6 and 11.17.0). Its suite run: 1709 pass, 7 skipped, 1 fail (`auto-push-release.test.mjs`, dead-pid lock; passed alone twice). Putting the files back while that Studio Pro is open breaks its next start.

Changelog fragment:
> **A hands-off run's commit leaves out the action files Studio Pro rewrote by itself (SPB-299).** The first start of an app in a newly opened Studio Pro can rewrite its modules' generated Java and JavaScript action files, with the hand-written code in them unchanged. `commit.mjs` now puts those back just before it commits, keeps a copy of each and names them with their count (`SET ASIDE`). A file whose own code or action the ticket changed is committed whole. The review and QA results no longer go stale over them. Sessions you drive yourself commit as before. Nothing to do.

For the 16 hands-off runs: `prove-hands-off.mjs` commits the rewritten files first, so change it so at least one run per version leaves them out of date and expects `SET ASIDE` and a small commit.

Tickets to file:
- `start.mjs`/`merge.mjs` refuse a dirty checkout, so files rewritten by an interactive start can block the next hands-off run (read, not tried).
- `run.md` line 197 has a run set the status "plan, awaiting approval on the review page", which the approval hook refuses.
- Optional: a way to bring an app's generated action files up to date on purpose.
- `auto-push-release.test.mjs` dead-pid test: safe against reused process ids.

**SPB-299 review 1:** 0 high, 3 medium (an edit outside the USER/EXTRA marks is left out of the commit, even one made after QA; a rerun after a failure names too few files; the refusal paths have no tests), 6 low. All sent back to its agent. Probes: scratchpad `review-299/`.

**Rows for the new versions (SPB-257/260):** an agent is adding them in its own worktree from `spb-257-version-runs`. Fields only the queued screen runs can prove get filled in afterwards.

## Version rows reported (SPB-257/259/260/262)
Branch `worktree-agent-aa5108cd00ecf20fc` (f0aabd62, 503c90c5, 6bec6250, on a merge of `spb-257-version-runs`). All 16 versions have a row; in a fresh review now. Not merged.
- To fill in from the screen runs: `sideBySide` and `directCommit` on 11.12.3, .4, .5, .7, .8. Then also: the row's `evidence`; the lists in `studio-pro-versions.test.mjs` (two places) and `side-by-side.test.mjs`; the table and "Screen steps" line in `tested-limits.md`; line 50 of `open-studio-pro/SKILL.md`; the entry in `research-notes.md` (rebuild the page).
- `handsOff` and `moduleUpdate` are null on the 11 new rows and 11.18.0. 11.12.2 `sideBySide` stays false until SPB-261.
- Step 6.4 of the recipe (rerun on this code) still to do; it should clear two old fails (11.16.0 `nanoflows/there`, 11.16.1 `design/clean`) and prove 11.17.1's own direct commit.
- SPB-260's busy port: a test with two real local servers and stand-in process answers. The live half (two real apps on 11.13+) is still to do.

Changelog fragment (add the five versions to the side-by-side sentence if their runs prove it, and hands-off as proven):
> **What a project must do:** nothing. On 11.12.3, 11.12.4, 11.13.0 and 11.14.0 a change isn't on disk until it is saved; the suite says so after each write and saves it.
>
> **Every Studio Pro release from 11.12.2 to 11.18.0 is supported, 16 in all (SPB-257, SPB-259, SPB-260).** New: 11.12.3, 11.12.4, 11.12.5, 11.12.7, 11.12.8, 11.12.9, 11.13.0, 11.14.0, 11.16.0, 11.16.1 and 11.17.1, each by its own run. They no longer take the careful route for everything: the suite knows how each one saves, checks errors, takes access rules and takes a new microflow. Two apps can be open side by side on 11.12.9, 11.13.0, 11.14.0, 11.16.0, 11.16.1 and 11.17.1; 11.17.1 also commits and pushes without a window. On 11.12.3 and 11.13.0 an access rule is changed by retiring the old one, and a retrieve's range is set in Studio Pro. Hands-off runs and Marketplace updates aren't proven on the new versions, so they stay off there. `tested-limits.md` has the table by version.

Tickets to file: warn at session start or before the first read when the connection serves another app (only writes are guarded); the launch's port check reads IPv4 only (low).

**Version rows review 1:** 0 high, 6 medium, 3 low; sent back. Every recorded result matches its row. To change: 11.17.1 `directCommit` to null until its rerun; `upgrade.mjs` calls six supported versions unproven; two launcher mutations no test notices; stale "11.12 and 11.15" wording. `together` is being extended to use the suite's launcher and try a taken port, for the live halves of SPB-260 and SPB-261.
Mine after the merge: the repo's CLAUDE.md side-by-side list; full reruns with 0 not run on the final code (recipe step 6.4); 11.12.2's hands-off rerun decides whether its `handsOff` stays true. Unexplained fails to clear: 11.12.6 `clash/combine`, 11.17.0 `nanoflows/there`, 11.18.0 `nanoflows/back`.

**Version rows round 2 reported** (af0c4b6c, 0454db76, 97eaba8e, f42e3475): all nine items fixed; second fresh review running on 6bec6250..f42e3475. 11.12.5, .7 and .8 screen runs filled in (`sideBySide` true, `directCommit` false); 11.12.3 and .4 still to come. The same agent is correcting the starter's old version wording in a separate commit (needs a starter patch release).
- Not run live yet: the new `together` (second app through the suite's launcher, and the `taken` check). It may stop on Studio Pro's Sign In start window; that Studio Pro then has to be closed before `--restore`.
- 11.17.1 `directCommit` stays null: a normal rerun commits through the window, so it can't prove it. Ticket: prove 11.17.1's direct commit with a suite copy that has the fact switched on.
- Ticket: one 11.16.0 write took 12 s to reach the disk (timer started before the call), while `lib/mpr-settle.mjs` waits for 8 s of quiet.

Changelog fragment, replacing the one above:
> **What a project must do:** nothing. On 11.12.3, 11.12.4, 11.13.0 and 11.14.0 a change isn't on disk until it is saved; the suite says so after each write and saves it.
>
> **Every Studio Pro release from 11.12.2 to 11.18.0 is supported, 16 in all (SPB-257, SPB-259, SPB-260).** New: 11.12.3, 11.12.4, 11.12.5, 11.12.7, 11.12.8, 11.12.9, 11.13.0, 11.14.0, 11.16.0, 11.16.1 and 11.17.1, each by its own run. The suite knows how each one saves, checks errors, takes access rules and takes a new microflow. Two apps can now be open side by side on 11.12.5, 11.12.7, 11.12.8, 11.12.9, 11.13.0, 11.14.0, 11.16.0, 11.16.1 and 11.17.1. On 11.12.3 and 11.13.0 an access rule is changed by retiring the old one, and a retrieve's range is set in Studio Pro. Committing without a window stays on 11.17.0 and 11.18.0 only; hands-off runs and Marketplace updates aren't proven on the new versions, so they stay off there. `tested-limits.md` has the table by version.
>
> **Fixed:** the check before a Studio Pro upgrade called a supported version "not proven" when two apps side by side hadn't been shown on it.
>
> **Changed:** the skills' error-check instructions go by what the connection takes (`filters`, `documents` or a script), so they hold on every supported version.

**Starter wording reported:** d1d280b7 on the version-rows branch, only `plugins/mendix-starter`; not reviewed yet (review it with the 11.12.3/.4 fill-in). Needs a starter patch release; its minimum suite version stays `^3.5.0`. `suite-version-starter` failed once under a 60 s limit, then passed twice: watch it in the whole-suite run. Possible ticket: on 11.16+ Claude could create the Java actions Josh creates now.

Starter changelog fragment:
> **What a project must do:** nothing. It needs no newer suite than before (`^3.5.0`).
>
> **Changed (SPB-262):** the setup steps go by what the Studio Pro connection takes, not by 11.12 or 11.15, so they hold on every version the suite supports. The whole-app error check now has the form for 11.17.0 and later too. Whether a migration's batch range can be set, and how an access rule is removed, come from the suite's own answer for the project's version.

**All screen runs done** (11.12.3 to .5, .7, .8: 16 pass, 0 fail, 1 not possible each); saved on `spb-257-version-runs` (0312e933).
**Version rows review 2:** 0 high, 5 medium, 8 low; sent back as the last fix round, with the 11.12.3/.4 fill-in. Its agent also runs live, through the queue: the new `together` on 11.12.2, 11.12.4, 11.14.0, 11.17.1 (SPB-261, and SPB-260's taken port) and the suite's own direct commit on 11.17.1 (so no ticket for that if it passes). After it reports: rerun the probes myself, a fresh review of the starter commit d1d280b7 and the last fixes, then merge.

**SPB-299 round 2 reported:** 41acc2ce (on a merge of main, 6ee90ab6). All 9 findings fixed; live on both commit routes on 11.12.6 and 11.17.0, all PASS; evidence in `spb-299-evidence/review-1/`. Second fresh review running. Full hands-off sessions weren't repeated on this commit: the 16-version runs cover that.
The cause it first gave for the failed start (a missing `CustomJavaAction` class) was wrong; the docs now say the cause isn't known.

Changelog fragment, replacing the first:
> **A hands-off run's commit leaves out the action files Studio Pro rewrote by itself (SPB-299).** The first start of an app each time Studio Pro is opened rewrites generated Java and JavaScript action files that are out of date in the checkout, with the hand-written code in them unchanged. `commit.mjs` now puts those back just before it commits, keeps a copy of each and names them with their count (`SET ASIDE`). A file with any change Studio Pro doesn't make itself is committed whole, and text outside the USER CODE and EXTRA CODE marks that Studio Pro dropped is named (`LOST OUTSIDE THE MARKS`). Changing one of these files after the review or QA makes that result stale. If the commit fails, the refusal says what was put back, and running it again names every file. On an app whose model can't be read for changes (MPR v1) nothing is left out, and a note names the files. Sessions you drive yourself commit as before. Nothing to do.

**SPB-258 convert back, round 2 reported:** 2348ed38 + f83050b7 (on a merge of main, a2d11782), branch `worktree-agent-a0fd49243180c5dbe`. All review findings dealt with; nanoflows part live 2 pass, 0 fail on 11.18.0, 11.12.6, 11.15.0 and 11.17.0; 11.18.0 with a window put in front twice finished both converts. convert-ui-search 29 pass. Second fresh review running. FeedbackModule (imported) on 11.18.0 has no Convert in its menu even with *Imported module* set off through the model service.

Changelog fragment, replacing the earlier one:
> **Turning a microflow into a nanoflow, or back, copes with another window coming in front.** That closes Studio Pro's right-click menu, and the suite took it for a missing Convert command. It now tries three times in all, before anything is pressed, and names the window if it has to give up. When Studio Pro doesn't offer Convert, the message lists what the menu did offer. Works both ways on 11.12.6, 11.15.0, 11.17.0 and 11.18.0; on 11.18.0 Studio Pro didn't offer Convert in the one imported (Marketplace) module tried. Nothing to do in a project, but leave the machine alone while a convert runs.

**SPB-258 convert back, review 2:** 0 high, 4 medium, 6 low; sent back as the last, small round. Must be fixed before the merge: a retry could send Esc to one of Studio Pro's own dialogs and lose what was in it. After it reports: rerun `review-258d/probe.ps1` myself, check the queue log, merge.

**SPB-299 review 2:** 2 high, 4 medium, 4 low; not merged, sent back with a different rule. Judging by the text who changed a file can't work: a ticket's own removal outside the marks was undone, and text Studio Pro dropped from a ticket's file was lost unnamed. New rule: record each action file before and after every app start; set aside only a file that equalled the last commit, was changed by a start and is untouched since. No record means commit it whole and name it. A rerun after a failed push should push the commit. After it reports: one more fresh review (the design changed), then merge.

## Version rows round 3 reported: 77c37ae2, clean, not merged; last fresh review running
All 13 findings dealt with. Live: `together` through the suite's own launcher, with the taken-port refusal, 4 pass on 11.12.2, 11.12.4, 11.14.0 and 11.17.1; both deliberate breaks noticed; 11.17.1's own direct commit reached the server. So `sideBySide` is true on all 16 (SPB-261's live proof) and `directCommit` is true on 11.17.1. One fail on the way: a Crash Report box on the second 11.17.1; the proof tool now closes it, and the rerun passed.
Not shown live: Claude's own `vc_commit` call through the guard on 11.17.1; closing the first app while the second stays open, on the versions other than 11.12.6, 11.15.0 and 11.17.0.
The full reruns' `sharing` part also tries the direct commit on 11.15.0, 11.16.0 and 11.16.1.

Suite changelog fragment, replacing the earlier ones:
> **What a project must do:** nothing. On 11.12.3, 11.12.4, 11.13.0 and 11.14.0 a change isn't on disk until it is saved; the suite says so after each write and saves it.
>
> **Every Studio Pro release from 11.12.2 to 11.18.0 is supported, 16 in all (SPB-257, SPB-259, SPB-260, SPB-261).** New: 11.12.3, 11.12.4, 11.12.5, 11.12.7, 11.12.8, 11.12.9, 11.13.0, 11.14.0, 11.16.0, 11.16.1 and 11.17.1, each by its own run. They no longer take the careful route for everything: the suite knows how each one saves, checks errors, takes access rules and takes a new microflow. Two apps can now be open side by side on all 16, 11.12.2 included. On 11.17.1 commits and pushes go over the connection with no window, as on 11.17.0 and 11.18.0. On 11.12.3 and 11.13.0 an access rule is changed by retiring the old one, and a retrieve's range is set in Studio Pro. On 11.16.0 and 11.16.1 Claude can make a Java action and compile it. Hands-off runs and Marketplace updates aren't proven on the new versions, so they stay off there. `tested-limits.md` has the table by version.
>
> **Fixed:** the check before a Studio Pro upgrade called a supported version "not proven" when two apps side by side hadn't been shown on it. It now says, a line each, what works on the project's version and isn't proven on the new one: hands-off runs, committing without a window, two apps side by side.
>
> **Changed:** the skills' error-check instructions go by what the connection takes (`filters`, `documents` or a script), so they hold on every supported version, not only 11.12 and 11.15.

Tickets to file:
- The Crash Report box on a second 11.17.1: why, and `close-app.ps1`/`vc.mjs` don't close it, so it could stop a session.
- 11.16 Java: changing a definition, and one with parameters; then the starter's Java steps could go over the connection.
- `lib/mpr-settle.mjs`: its 8 s wait against a 12 s write seen once on 11.16.0.
- Upgrade check: also say when Marketplace updates aren't proven on the target.
- Unexplained fails: 11.12.6 `clash/combine`, 11.17.0 `nanoflows/there`, 11.18.0 `nanoflows/back` (the full reruns may clear them).

## SPB-258 convert back merged (19ffd839)
Branch head 351df724; worktree and branch removed. I read the final diff and reran the reviewer's probe: a Studio Pro window over the row now ends the convert at once with no key sent (`dialog`, `covered`), a popup that closes while read is retried (`gone`), an error during a look closes the menu (`throwstill`). Live on the fix: nanoflows 2 pass on 11.18.0 and 11.12.6; Preferences left open over the App Explorer on 11.18.0 stayed untouched and nothing converted. Whole suite on the merge: running from the worktree `main-check`.

Changelog fragment, replacing the earlier ones:
> **Converting a flow copes with another window coming to the front (SPB-258).** Another program's window closes Studio Pro's right-click menu, and the suite then said "No 'Convert to microflow' in the context menu" although the command was there. It now takes the front again and reopens the menu, three tries in all, and says which program was in front. If the command really is missing or disabled, it prints what the menu offered. If one of Studio Pro's own windows is open (a question, properties, preferences), the convert stops at once and leaves that window as it is. If pressing Convert times out, the suite reads the model and says whether the flow was converted, instead of "nothing was converted". Nothing to do in a project.

**Version rows, review 3 (77c37ae2):** 0 high, 5 medium, 8 low; no value contradicts a result. Small fixes sent back (upgrade check says every fact lost; a crashed second Studio Pro no longer passes; a test for the Crash Report press; `together` also closes the first app; `sharing` also takes the documented `vc_commit`/`vc_push` route). I check that diff myself, then merge.
The final reruns on all 16 then close findings 4 and 5: nine versions had the second app opened by the proof's own opener only, with no taken port tried.
SPB-260: reads can still come from the wrong app when Studio Pro was opened by hand on a taken port. Split that into its own ticket at closing, don't tick it as covered. SPB-261 still needs its 11.15.0 hands-off run.
Mine: CLAUDE.md:144 (side by side is all 16 now).
Ticket to file: the starter gives Josh the Java actions (`manual-steps.md` A4 to A6) that Claude can make on 11.16+.
Leftover: twelve old `throwaway-<v>-b.model-token` files in `%LOCALAPPDATA%\mendix-agentic`, from our own proof runs; the reruns replace and remove them.

## Version rows merged (34da5f44); full reruns started
30ec035d (seven small fixes) read by me and merged; CLAUDE.md:144 corrected; the worktree and the branches `worktree-agent-aa5108cd00ecf20fc` and `spb-257-version-runs` removed. Every affected test file passed singly; the whole suite on this merge is still to run (the one going is on 19ffd839).
Full reruns of all 16 versions: `scratchpad/final/run.mjs quiet|screen`, from the worktree `final-runs` (34da5f44), results in `scratchpad/final/out`, logs in `final/logs`. 11.17.0 and 11.12.6 last, since SPB-299 uses their test apps. SPB-299 isn't in this code: its own runs and the 16 hands-off runs cover it.
Then: rows' "only the second app closed" wording once `together/first` passed; `directCommit` on 11.15.0/11.16.x if `sharing/direct` shows it; results to `planning/reviews/version-runs/`.

Changelog lines that change:
- Suite, *Fixed*: "It now says, a line each, what works on the project's version and doesn't, or isn't proven, on the new one: hands-off runs, committing without a window, two apps side by side, the Marketplace update that keeps a project's changes, changes saving themselves, changing access rules in place, and setting how many rows a retrieve fetches."
- Starter, *Fixed*: "Installing the Unit Testing module goes by whether the connection has the install tool, not by the Studio Pro version."

**Whole suite on 19ffd839 (SPB-258 convert back):** 1732 pass, 0 fail, 7 skipped (31 min while other work ran); planning/tools 143 of 143. The same on 34da5f44 (version rows) is queued: `scratchpad/main-rows-suite.log`, `main-rows-tools.log`, and the starter's.

**Whole suite on 34da5f44 (version rows):** 1740 pass, 1 fail, 7 skipped; planning/tools 170 of 170; starter 24 of 24. The fail, `screen-demo-live.test.mjs`'s SPB-211 title card timing, came with a full rerun going at the same time and passed alone.
**Full reruns, first find:** `session/paid` failed on 11.18.0 and 11.17.1. The proof was out of date, not the suite: since SPB-293 the first clean answer after an open clears nothing and the hook says to ask again (or save first), and the proof asked once. Fixed in 21747c09 (planning/tools only; the suite's code is the same as in 34da5f44). 11.18.0, 11.17.1 and 11.16.1 started before it, so their `session` part runs again and lands, with their screen half, in `<v>-partial`.
**Full reruns, 03:35Z:** 11.16.0 55 pass, 0 fail; 11.15.0 53 pass, 0 fail (first halves). 11.18.0's screen half 20 pass, 0 fail (`nanoflows/back` fixed; exit 1 only for the warning about a Crash Report box when a Studio Pro was closed in `together`). `session/paid` passes on 11.16.1 with the proof fix.
11.14.0's first half stopped: a version that doesn't save by itself needs the input lock to save and close, and the other lane held it. So 11.14.0, 11.13.0, 11.12.4, .3 and .2 now run their first half in the screen lane too: `final/run2.mjs quiet|saves` replaces `run.mjs quiet`; `run.mjs screen` goes on. 11.14.0 and 11.13.0 were left open and get put back by their next run (or `--restore`).

### 2026-12-25 05:45Z: `microflows/clean` on the five versions that don't save by themselves
- Failed the same way on 11.12.2, 11.12.3, 11.12.4, 11.13.0 and 11.14.0 (first halves otherwise 0 fail). Cause: the proof, not the suite. Since SPB-293 a clean answer is compared with mx check of the **saved** app; on these versions a new document is on disk at once and a later change isn't. In a real session the hooks' write log makes check-all say "save first"; the proof writes past the hooks, and this check didn't save before.
- Fixed in 66142165 (settle before `microflows/clean`, and the same order in the two `clean` checks of `parts/rare.mjs`); prove-version tests 49/49. Not reviewed yet: include it in the next fresh review.
- `microflows,background` rerun on all five from `main-check` (now at 66142165): results in the scratchpad's `final/out-micro/`, logs `final/logs/<v>-micro.log`.

### 2026-12-25 06:15Z: all 16 first halves done
- 11.17.0 55 pass, 11.12.6 52 pass, both 0 fail (the old unexplained `nanoflows/there` on 11.17.0 and `clash/combine` on 11.12.6: the first passed; the second is in the screen half).
- 11.14.0's rerun of `microflows` failed on the proof itself: `disk()` stopped on Studio Pro's own `mprjournal_*` file going while it looked. Fixed in `session.mjs`; 11.14.0 queued again. Not reviewed yet, as 66142165.
- **directCommit on 11.16.0**: made by the suite's own commit from a copy whose table allows the route (committed, pushed, Studio Pro note: yes). Set the rows true together once every screen half is in, then rerun `sharing/route` there (Claude's own vc_commit, not possible while the table says false).

### 2026-12-25 08:35Z: screen halves, and direct commit on 11.15/11.16
- Screen halves done with 0 fail on 14 versions; 11.17.0 and 11.12.6 still queued. 11.14.0's `microflows,background` rerun: 11 pass, 0 fail. Four versions' reruns still queued (11.13.0, 11.12.4, .3, .2).
- `sharing/direct` passes on 11.15.0, 11.16.0 and 11.16.1. Decision (conservative): the rows stay `directCommit: false` this release. The Commit window refuses an app with errors; whether vc_commit does is unproven, and Ameristar and Talon are on 11.15.0. The rows' evidence and tested-limits.md say so: branch `spb-257-direct-rows` (e0787cde), not merged. So the runs' "directCommit: table false, run true" is explained. Ticket filed for turning it on.
- Changelog fragment: "On 11.15.0, 11.16.0 and 11.16.1 Studio Pro's commit with no window was seen to work on a test app; the suite still uses the Commit window there."
- Fresh review of 66142165, 2ec095fd and e0787cde: all sound, five low findings, all fixed and merged (a journal file no longer counts as saved and the proof waits after a save; wording says the 11.17+ question is open too; `EXPLAINED` has the three versions). SPB-300 is the ticket. Whole suite not run yet on this merge: it comes with SPB-299's.

### 2026-12-25 09:35Z: all 16 versions through both halves
- The reruns after the save fix: 11.12.2, .3, .4, 11.13.0 and 11.14.0 each 11 pass, 0 fail. 11.12.6 whole: 70 pass, 0 fail (`clash/combine` passes, the old unexplained fail is cleared).
- 11.17.0: 74 pass, 1 fail: `running/red`. After a stop, `app-run.mjs --restart` sent run twice, the connection's call timed out both times, and no build began within 180 s each (427 s in all). It passed on 11.17.0 in the earlier run, and in this round on 11.17.1, 11.18.0 and 11.16.0. Rerunning that part three times (`final/out-red1..3`, logs `final/logs/11.17.0-red<n>.log`).
- When those are in: copy the results into `planning/reviews/version-runs/` (full runs, plus the partial reruns of `session` and `microflows,background`) and update the rows' evidence.

### 2026-12-25 10:20Z: SPB-299 third report (2b339f58, not merged yet)
- Rule rebuilt on a record of what each start changed (`start-record.mjs`); all 10 findings handled. Live PASS on 11.12.6 and 11.17.0 by Studio Pro's commit on the final commit, by git on earlier commits; full hands-off PASS on both (50 set aside, 8/8 checks). Affected test files 337 pass; whole suite not run. Conflicts with main only in research-notes.
- Limits: an edit outside the marks made while the app starts is left out (copy kept); MPR v1 only by tests; 11.15 and 11.18 not tried live.
- New behaviour: a hands-off run's direct `mendix_app run` is refused; a failed push is rerun with `commit.mjs`; `park.mjs` keeps an unpushed commit under `refs/mendix-agentic/parked/`.
- Changelog: "Generated files a start rewrites stay out of a hands-off ticket's commit": full fragment in the agent's report; points: commit.mjs leaves out action files only a start changed (`SET ASIDE n`, copies in `-set-aside`); a file the ticket changed is committed whole (`LOST OUTSIDE THE MARKS` names dropped text); unrecorded starts: whole, with a note; MPR v1: committed and named, no stale review; after a failed push run commit.mjs again, it closes Studio Pro's box; direct `mendix_app run` refused in a hands-off run; projects do nothing.
- Tickets to file: `vc.mjs` doesn't answer the "could not be sent to the remote repository" box (read, not tried); the rest are in the list already.
- prove-hands-off: at least one run per version with the generated files out of date.

### 11.17.0 `running/red` fails every time (4 of 4)
- Probable cause: SUB_Number_Double open in a tab, so the model service's change is unsaved, and Run raises "The following documents contain unsaved changes ... continue?". RED-LOOK run records the windows (`scratchpad/red/windows.txt`). If so: `app-run.mjs` (and `run-app.ps1`) must save or answer that box.

### 2026-12-25 10:35Z: SPB-299 fresh review of 2b339f58; the 11.17.0 run fail
- Review: hold for finding 1 (an edit outside the marks that a start erases completely isn't named) and 2 (a renamed action's old file is put back); 3 to 6 small. All sent back to the same agent; then I rerun the reviewer's probes (`scratchpad/review-299c/`, p1..p4) myself, merge. Merge with main tried on `spb-299-merge` (worktree merge-299, a81f94b8): only research-notes conflicted.
- 11.17.0 `running/red`: confirmed, Studio Pro's Question about the open SUB_Number_Double holds the run. Branch `spb-257-run-unsaved` (on top of a81f94b8): `run-question.ps1`, called by app-run.mjs and run-app.ps1, answers Cancel and names the documents. Live: named at once, but after save-app.ps1 the question came again; looking at what the save does (`scratchpad/red/run2.log`, `out2`).

### 2026-12-25 11:05Z: SPB-299 fixed and checked, run question fixed after review, both merged on `spb-299-merge`
- SPB-299: 46793776 fixes all six findings; the reviewer's own probes (p1, p2 A/B/D/E/G) rerun unchanged by the orchestrator: all as wanted. Limit: no live log of when Studio Pro removes a renamed action's old file.
- Changelog changes to the SPB-299 fragment: a file the ticket changed is always committed whole, and text a start dropped from it is named with the path of the file as it was, also when the start left the file as the last commit has it; files of an unrecorded start are committed whole with a note; an action file a start removed stays removed and is named; MPR v1: committed and named, no stale review. In a hands-off run `mendix_app` directly may only ask for status or stop. Starting a ticket over moves the earlier try's files aside; a second park still names the first one's commits; `commit.mjs` says when a commit is waiting that it can't tell is its own.
- Run question (`spb-257-run-unsaved`, 4267e25f): why saving didn't help: for a change made by the model service to an open document, File > Save All stays greyed out. So the question is answered Save and continue, and passed live on both routes (9e5e7c52). Review: a commit's or pull's own question would have been answered too, and few tests; fixed: a look before the run (`-Look`), nothing pressed when a question was there or the look failed; SAVED only when pressed. New `run-question.test.mjs` and harness; the reviewer's mutations are caught. Live rerun of both routes on 4267e25f queued (RQ3, `final/out-rq3*`).
- Changelog fragment: "Starting the app when a document is open and unsaved: Studio Pro asks to save it first and nothing started. The suite now answers Save and continue and names the documents (this saves your own unsaved edits in them too). A question that was already open is left alone, and the app isn't started."
- SPB-301 (the same unsaved state at commit, save and close): agent a49de58d19d55d5f7 working, evidence in `spb-301-evidence/`; told to bring in 4267e25f.
- `spb-299-merge` = main + both (967cb5af). Whole suite running (`scratchpad/suite-299/`). Then merge to main, remove worktrees merge-299, run-unsaved, agent-a3d62cac43ed38b69.
- Results of all 16 versions are in `planning/reviews/version-runs/` (index: its README.md).

### 2026-12-25 12:10Z: on main: SPB-299 and the run question; SPB-301 in review
- main 1d0a4fcb = SPB-299 + run question. Whole suite on it: 1,974 pass, 0 fail, 7 skipped (no Playwright). RQ3 live reruns pass on both routes. Worktrees merge-299, run-unsaved, agent-a3d62cac43ed38b69 removed.
- Branch `spb-257-out-of-date` (worktree main-check, 2f5037c8, not merged): `prove-hands-off.mjs --out-of-date` leaves the files Studio Pro rewrites as they were, and passes only when the run left them out. Use it for the final 16 runs: `node <scratchpad>/lane.mjs screen HANDSOFF-<v> -- node planning/tools/prove-hands-off.mjs <v> --out-of-date --out <dir>`. An early run on 11.12.2 is going (`scratchpad/handsoff/`).
- SPB-301: 6c74fd02 (worktree agent-a49de58d19d55d5f7, on 4267e25f). The change is on disk all along; Studio Pro only counts the open document as unsaved. Save All greyed out: save-app.ps1 opens Commit, answers Save and continue, cancels. Live on 11.12.6, 11.15.0, 11.17.0; report's changelog fragment is in the agent's report: "A document that was open in Studio Pro while a suite script changed it no longer blocks a commit or a close (SPB-301) ... Projects have nothing to do." Fresh review running (`scratchpad/review-301/`).
- Tickets to file from 301: a save after the review changes the .mpr, so `commit.mjs --via studio-pro` may ask for review and QA again (read, not run); `revive.mjs` could answer Save before it force-stops; a direct `vc_commit` held by the question is only in the docs. The ticket's own text says the change can be lost: correct it when closing.

### 2026-12-25 12:35Z: SPB-301 review: 4 blocking; hands-off on 11.12.2 passes
- Hands-off 11.12.2 `--out-of-date` on 2f5037c8: PASS, 10.6 min, $2.85, 50 of 50 rewritten files left out (`version-runs/11.12.2-hands-off.md`). `spb-257-out-of-date` merged to main (621d31de; its diff not reviewed by a fresh agent yet: do it with the release review).
- SPB-301 review of 6c74fd02 (probes `scratchpad/review-301/`): blocks: "saved" without proof; an app with errors can't get "nothing unsaved" (convert-flow, mx check refuse); an Error counted as clean; a save after the review makes commit.mjs refuse. No route presses Commit, Push or Pull. Sent back to a49de58d19d55d5f7 with a narrowing: only `save-app.ps1 -ForCommit` opens Commit; plain save-app stays as it was. That is round 1 of 2.
- SPB-258 real project on 11.18.0: agent a8b840d07aa5cf7e6 (Purchasing, Talon or Ameristar copy, evidence `spb-258-evidence/real-project/`).

### 2026-12-25 12:55Z: the hands-off proof's `--out-of-date` reviewed and merged
- Fresh review: 0 high, 2 medium, 4 low; all fixed: every rewritten file needs its copy in the set-aside folder, the switch lives in the run's record and `settle` refuses a pass without the check, a start that rewrites no action file ends before the paid sessions, other changed files are committed apart. 41 tests pass; the 11.12.2 run's own files read "50 of the 50".
- All 16 final runs: `prove-hands-off.mjs <v> --out-of-date`, once SPB-301 is merged. Recipe (`new-studio-pro-release.md`) says so too.

### 2026-12-25 14:20Z: SPB-258 proven on a real project; SPB-301 round 2 and SPB-302 together on `spb-302-main-window`
- **SPB-258 criterion 4 met:** Talon Scheduler copy (`~/Mendix/talon-1118-proof`, bare remote beside it) 11.15.0 to 11.18.0: 0 new errors, opened, read, written, converted, committed, pushed, run, 56 of 56 unit tests; real checkout unchanged. Evidence `spb-258-evidence/real-project/`. A clone doesn't hold private constants. The conversion rewrote 484 of 635 model files: merge branches first.
- 6a52925a (branch `worktree-agent-a8b840d07aa5cf7e6`): `upgrade.mjs ready` says how much is rewritten and which branches aren't merged. Review: 8 findings, sent back to a8b840d07aa5cf7e6.
- **SPB-302** (new, mine): a mouse hint was taken for the main window. `main-window.ps1` overrides MainWindowHandle and CloseMainWindow for studiopro (72ef8f39, 86c401c1). First review: the close paths had it too, two of them then force-stop; fixed.
- **SPB-301 round 2** 7dfd9d28: narrowed (only `save-app.ps1 -ForCommit` opens Commit), all findings fixed, real Commit window seen live on 11.12.6 and 11.17.0. Changelog fragment: "A document open in Studio Pro and changed by a suite script no longer blocks a commit (SPB-301) ... `save-app.ps1 -ForCommit` clears that ... A hands-off run does it before the review is recorded green. Closing the app answers Save and names the documents, and a park keeps copies ... Nothing to do in a project."
- SPB-302 fragment: "A mouse hint in Studio Pro is no longer taken for its main window: a save was refused with 'Studio Pro has a dialog open', and a request to close could go to the hint, after which it was stopped by force."
- Merged together as 81d5b80c in worktree `main-window`; fresh review and whole suite running (`scratchpad/suite-301/`). Then: merge, all 16 hands-off runs.
- SPB-303 (revive.mjs answers Save) filed; SPB-300 has the finding that 11.18.0's vc_commit takes an app with errors.
- For Josh's final report: SPB-301's agent printed Titan Time's local model-service token (127.0.0.1 only) into its own transcript; it changes at the next launch of that Studio Pro.

### 2026-12-25 15:10Z: SPB-301 last round; SPB-258's notice merged
- 5a430070: `upgrade.mjs ready` names the rewrite and the unmerged branches (9ce2ea11, all 8 findings fixed, 51 of 51 tests). Fragments: "Before a move to a newer Studio Pro, `ready` says what it does to work on other branches (SPB-258) ..." and "Converting flows with a log step: avoid it; on 11.18.0 the log node name is lost."
- Review of 81d5b80c (SPB-301 round 2 + SPB-302; probes `scratchpad/review-301b/`): blocker: the save before `code-reviewer green` could record unreviewed content as reviewed. Decision: that save is a help, never a condition: red only when files other than the .mpr changed or something of ours is left open; else green with a note (commit.mjs still refuses changed files). Nothing presses Commit and Push. Sent to a49de58d19d55d5f7 as the last round, with short live runs on 11.12.2 and one more; it merges spb-302-main-window first. After it: rerun the probes myself, whole suite, merge, all 16 hands-off runs.

### 2026-12-25 (later): SPB-301 and SPB-302 merged (cf752582); the 16 hands-off runs started
- SPB-301's last round 1e7180f6: all ten findings fixed. Checked by me: diff read; live logs p15 (11.12.2: an unsaved write came out red, green the second time) and p16 (11.12.6: reviewed, committed, pushed, twice); three guards broken in scratch copies, each caught by its own tests, the unbroken copy passes. Whole suite on 1e7180f6: 2,013 pass, 0 fail, 7 skipped (no Playwright); main's code is identical to it.
- Not tried live: this round's code on 11.15.0 and 11.17.0, an MPR v1 app, a real held lock through gate-result.mjs, a real Committing/Pushing window while closing.
- Changelog, SPB-301, replacing the hands-off sentence: "In a hands-off run, `gate-result.mjs code-reviewer green` saves the app first when Studio Pro has it open. That save is a help, not a condition: if it can't be made, the result is green with a note. If it writes any file besides the `.mpr` (in an app with everything in its `.mpr`: any change), the result is red and names the files, because nobody reviewed them; review them and record the result again. The first time in an app that can be `.gitignore`, to which Studio Pro adds two lines. It is also red when a window the save opened is still open. Give the command 300 s." And: "`save-app.ps1 -ForCommit` takes `-Seconds` (default 100), says 'nothing to save' only when Save All is greyed out, and never presses anything while Studio Pro is committing or pushing."
- Optional ticket: treat Studio Pro's own two `.gitignore` lines as reviewed (saves one review round in a new app).
- Running: `scratchpad/all16.sh` from worktree `main-check` (cf752582): `prove-version 11.18.0 --screen-only` (SPB-302's last criterion), then `prove-hands-off <v> --out-of-date` on all 16; results `scratchpad/handsoff-final/<v>/` and `<v>.log`; stops after two fails in a row; rerun some with `all16.sh <v> <v>`. Next: file results in `planning/reviews/version-runs/`, the version rows, docs, one release.

### 2026-12-25 16:30Z: .gitignore fix merged; all 16 hands-off runs started on it
- `prove-version 11.18.0 --screen-only` on cf752582: 20 pass, 0 fail (SPB-302's last criterion). Files: `scratchpad/handsoff-earlier/version/`.
- Hands-off on 11.18.0 and 11.15.0 (cf752582) failed only on `.gitignore`: Studio Pro adds ignore lines as the cancelled Commit window opens, and they were pushed. Fixed (27535998, then c206608b after a fresh review: 0 blocking, 2 medium, rest low): `save-app.ps1 -ForCommit` cuts them off again. 11.18.0 then passed, on 56d934d2 (3 files pushed, all the ticket's).
- Known limit, documented: a commit through Studio Pro's own window (`--via studio-pro`) adds the lines again and takes them along.
- Fragment (SPB-301): "Studio Pro adds ignore lines to the app's `.gitignore` when its Commit window opens; the cancelled commit's are cut off again, so they aren't pushed with a ticket."
- Running: `scratchpad/all16.sh` from `main-check` at main, all 16; results `scratchpad/handsoff-final/`.

### 2026-12-25 19:30Z: 14 of 16 hands-off runs pass; two reruns going
- 14 pass on cc3e2b96. 11.12.4 and 11.12.3 failed on the proof command, not the suite: both sessions showed the test red, with `time node ...`, which `ranRed` didn't accept. Fixed e3b7265b (41/41 tests; all 16 saved logs now read red). Rerun of both: background, `scratchpad/handsoff-final/`; the failed reports are in `scratchpad/handsoff-earlier/<v>-time-prefix`.
- Branch `hands-off-rows` (worktree of that name): rows `handsOff: true` on all 16, tests, README, tested-limits, research notes, results index, draft changelog. **Merge only when both reruns pass.** Then copy the results into `version-runs/`.
- Follow-ups filed: SPB-304 to SPB-311 (grouped).
- Left after that: `prove-version` on 11.12.2 and 11.12.6 on the release code (SPB-257), a fresh agent follows `new-studio-pro-release.md` for 11.17.1 (SPB-262), whole suite, release, close tickets.

### 2026-12-25 19:55Z: all 16 hands-off runs pass; merged eb56670e; last checks going
- Reruns of 11.12.3 and 11.12.4 pass on e3b7265b. Results in `version-runs/`; rows on; fresh review of the rows: 9 findings, all fixed (ca832c31).
- Running from `main-check` (eb56670e, don't touch): `prove-version` 11.12.2 and 11.12.6 (`scratchpad/final-prove/`), whole suite (`scratchpad/final-suite/`). SPB-262's agent follows the guide for 11.17.1 in its own worktree; it renames the old test app to `throwaway-11.17.1-before-262`.
- Release-notes review running on `planning/drafts/changelog-next-release.md`.

**2026-12-25 21:20Z.** Whole version checks on eb56670e: 11.12.2 67 pass / 0 fail / 11 not possible, 11.12.6 70 / 0 / 8
(`version-runs/*-final.*`, SPB-257 criterion 4). Whole test suite on eb56670e: starter 24/24, tools 174/174, plugin 1783 of 1792 with
2 fails, both speed limits (`nested-sign-in` 3000 elements 635 ms a look; `screen-demo-present` nodeProcesses 14 ticks); rerun alone queued.
`convert-ui-search` still queued for the screen. Waiting on: SPB-303's agent (has the screen), SPB-262's agent (next).

**2026-12-25, later.** The suite's two fails pass alone; `convert-ui-search` 31/31. Both agents reported; each branch is with a fresh reviewer:
- SPB-262 `worktree-agent-a544a7de4be85ca02` (6 commits on eb56670e): guide followed on 11.17.1, final run 75 pass / 0 fail / 3 not possible. Merge whole; the net change to the row is its evidence text. Old test app kept as `throwaway-11.17.1-before-262` + `throwaway-11.17.1-remote.git-before-262` (its remote points at the new app's: don't push from it). Not redone: the silent install.
- SPB-303 `worktree-agent-ae10977e39df3a421` (cb9b95be, d108c8fc, 0a4fc0c0 on f01e01ed): live on 11.17.0 both closes answer Save; forced stop with stand-ins only. A Studio Pro held open by another window is left alone, exit 1. Starter text changed too (goes in 3.1.2). Changelog fragment is in its report: revive and hands-off close answer Save; merge refusal gives the save command; server messages name the git sign-in.

**2026-12-25, SPB-262 merged (5a13d0d5)**, 8 review findings fixed, live pane read passes, worktree gone. At closing: criterion 4 isn't met as worded (the silent
install and the release weren't exercised in the trial); say so, and split what's left.
**SPB-303 review, round 1:** criterion 2 not met. A Studio Pro that still answers was force-stopped, also in the middle of a slow save; a save error box with no
owner was closed unread; one blocked look could pass the 120 s limit. Back with the same agent. Rule set: force only one that doesn't answer (or has no window left); otherwise leave it open, exit 1.
Reviewer's probes: scratchpad `review-303/`. After this round, rerun the probes myself.

**SPB-303 round 1 fixes in (0fdca675)**, full run 1932 pass / 7 skipped / 1 fail (`after-sign-in` "(round 2)…", passes alone 3/3). Live on 11.17.0: revive, closeStudioPro, and a
real failed save (box has an owner, app left open, text named). Limits now 240 s / 300 s, reopen 42 min, documented 48/52 min. Second fresh review running on the whole branch.
The changelog fragment is replaced by the one in the agent's second report (answers Save, forced only when silent 60 s or no window left, close-app names boxes, 48/52 min, merge command, sign-in named).

**SPB-303 review, round 2 (last):** the close loop holds in the same Windows session. Sent back: from another session or ssh the windows can't be listed and an answering Studio Pro is
force-stopped; a second `park.mjs` after a close that saved throws the saved edit away without a copy (older gap); lost messages in run/commit/park; smaller text. Then I rerun
the probes (`review-303/`, `review-303b/`) myself, merge, whole suite, release. Ticket if left out: the splash taken for the main window.

**2026-12-26 02:45Z. RELEASE UNDER WAY.** SPB-303 merged after round 2 (d0397441; both reviewers' probes rerun by the orchestrator, all as the rule says); worktree gone.
Release lock held (3.6.0, 8 h). Release commit 697fae34 (suite 3.6.0, starter 3.1.2), **not tagged or released yet**. Running on it from `main-check`: every test set
(scratchpad `rel-suite/`), live hands-off + session/sharing/clash on 11.18.0 and 11.12.2 (`rel-live/`), a fresh check of the notes. Then: fixes, tag both,
push main, move `release`, push both tags, `release-lock.mjs end`, check `git ls-remote`, close the tickets.

**2026-12-26: RELEASED suite 3.6.0 and starter 3.1.2** at a6cee84f; `git ls-remote` shows `main`, `release` and both tags there. Lock removed, `main-check` gone. `clash/combine` on
11.18.0 failed once in three runs (SPB-312). Left: tick and close 257-262, 274, 278, 292-294, 296, 299, 301-303 (a fresh agent is matching criteria to evidence), then the final report.

**Closed 2026-12-26:** SPB-258 to 262, 274, 278, 292, 293, 294, 296, 299, 301, 302, 303. Split off: 312 (combine on 11.18.0), 313 (guide on a real new release), 314 (generated files in the
cases left), 315 (save-app names the document). **Running:** whole `prove-version` on 11.12.6 then 11.12.2 on the released tag from `main-check` (scratchpad `released-prove/`), for SPB-257 criterion 4;
then close SPB-257 and look at the epic SPB-253, remove `main-check`, final report.

**2026-12-26, finished.** Whole runs on the released 3.6.0: 11.12.6 70 pass / 0 fail / 8 not possible, 11.12.2 67 / 0 / 11. SPB-257 and the epic SPB-253 closed; `main-check` gone; only Titan Time's Studio Pro
(pid 7184) open. **For Josh:** replace `MENDIX_PAT`; `planning\tools\studio-box\install.ps1` on both boxes; SPB-295 (about 10 min); what to delete: `throwaway-11.17.1-before-262`,
`throwaway-11.17.1-remote.git-before-262`, `talon-1118-proof` and its remote, folder `agent-a8b1916abde17d2e6`, six old branches; Mendix CLI 0.9.0-beta. Not done by design: 252, 267, 277, 285, 287, 295, 297, 298, 300, 304 to 315.
