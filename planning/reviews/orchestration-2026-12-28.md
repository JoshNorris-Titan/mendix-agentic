# Clearing 11 tickets: running notes (2026-12-28)

Josh's go (2026-12-28): an autonomous session on SPB-316, 317, 318, 323, 324, 325, 327, 328, 329, 332 and 333, recommended answers throughout, **one suite release and one starter release at the end, `release` moved by the orchestrator** (his answer, 2026-12-28).
Starting point: main 79d6c175, suite 3.7.0, starter 3.1.2.

**Left alone:** SPB-311 (another session on this machine; its full runs read this checkout's plugin files), 247/252 (Josh), 298, 277, 313, 263.

**Nothing under `plugins/` or `planning/tools/` is merged into main until SPB-311's full runs have ended** (`full37d` in that session's scratchpad).

## Builders (each in its own worktree and branch)
| Group | Tickets | Main files | Live |
|---|---|---|---|
| pages | 317, 318 | hooks/model-preflight, after-page-write, hooks.json, page-guard, role-visibility, pages.md | 11.15.0 or 11.16.1 |
| ledger | 329, 323 | hooks/lib.mjs, shared-file, after-tool, error-gate, park, error-check | none |
| scripts | 325, 324, 333, 332 | run-app, close-app, ui.ps1, start-record, set-aside, set-mcp-port, set-run-config, role-pages.test | 11.17.0 if the box shows |
| commits | 328, 327 | guard-handlers, direct-vc, vc-connection, save-app | 11.15.0 and 11.17.0 |
| starter | 316 | starter docs and skills | 11.17 or later, new app |

Studio Pro and the screen: one at a time, through the queue SPB-311's session uses too:
`node C:/Users/josh52/AppData/Local/Temp/claude/s/915623424935/scratchpad/lane.mjs screen SPB-<n> -- <command>`. Titan Time's Studio Pro (pid 7184) is never touched.

## Log
- 12:40: five builders launched about 11:55. Branches: spb-317-page-guard, spb-329-ledger, spb-325-scripts, spb-328-commits, spb-316-starter-java (worktrees `.claude/worktrees/agent-*`). SPB-311 is on run 1 of 3 and holds the screen queue; 317, 316, 328 and 325 wait in it for their live runs.
- Scripts group committed (6d36f8f7, bec50388, 8bc51706, e7123229): fresh review running before its live try, probes in scratchpad `review-325/`. Ledger group committed 36ea2541, 931e0324; not reported yet.
- **329 + 323 reported** (36ea2541, 7a33be67). Fresh review running, probes in scratchpad `review-329/`. 556 related tests: 553 pass, 3 fixed in the test helper; `combine-short` not finished.
  Fragment: Several hooks writing the list of documents that owe an error check at once no longer lose entries. A write made while another program holds the list is kept beside it and counts; if even that fails, Claude is told that the whole app owes a check. The error check counts a write from when it was really sent: a clean check made while a write was still held by the checks before it doesn't clear that write. *Must do:* nothing; restart sessions open in the same workspace so all of them use the lock.
  To file, maybe: a write sent but not returned can be cleared by a clean check 3 s or more after it was sent (read, not reproduced).
- **Scripts group (325, 324, 333, 332) review, round 1:** 0 high, 2 medium (the settings-file wait can make another writer's save fail and its test is flaky; old records aren't removed, only copies), 6 low. 332 met; 333 met with the flaky test; 325 met on stand-ins; 324 partly. All eight sent back to the same agent. `set-aside.test.mjs` still has to be run to the end.
- **329 + 323 review, round 1:** 0 high, 2 medium (a slow check can still clear a write let go meanwhile: 323 #1 partly met; `mx-check.mjs` and `check-all.mjs` don't see writes kept beside the list), 4 low. 329 met apart from that gap: 291 of 291 writes kept with 210 processes killed. All sent back, including a write sent but not returned (no separate ticket then).
- **SPB-311's run 1 of 3 failed** (12:47): only the screen-demo line-up test ("recorded under load"), 1988 pass. That is SPB-330's reopening trigger; Josh asked whether to reopen it and add it here. No answer yet.
- **329 + 323 fix round 1 done** (8c25305c, 9c78958c). Second fresh review running, probes in `review-329b/`. 354 of 354 related tests, combine-short 69 of 69; kill test 608 of 608 kept. after-tool at worst 27.3 s of its 30 s on the busy machine.
  Fragment, replacing the first: Several hooks writing the list of documents that owe an error check at once no longer lose entries. A write made while another program holds the list is kept beside it, and everything that reads the list counts it, `mx-check.mjs` and `check-all.mjs` too. If even that fails, Claude is told that the whole app owes a check. When several subagents wrote the same document, each is held up until it has a clean check. A clean error check clears a write only when the check was asked for after the write went out and came back. A write still held by the checks before it, or still on its way, stays on the list, and Claude is told to check again. One whose return was never noted counts as on its way for 50 seconds. *Must do:* nothing; restart sessions open in the same workspace so all of them use the lock.
  To file: "written since the last save" (`unsavedWrites`, `summary` in hooks/lib.mjs) still uses the time from before the pre-write checks: a write held during a save can look saved (read, not reproduced).
- **329 + 323 review, round 2:** 0 high, 3 medium (a timed-out write cleared too early; a refused or declined write blocks the next clean check for 50 s; two subagents on one document block each other's stop over and over), 5 low. Ordinary write, check, clear works at the first try on 11.12.6, 11.15.0, 11.17.0. 329 all met; 323 #2 not for refused writes. Last fix round sent; then rerun `review-329/` and `review-329b/` and merge.
- **Scripts group fix round 1 committed** (041a69a1, b6e3c951, 6fd03386, ef0397e1), not reported yet (waits for its live try). Second fresh review running, probes in `review-325b/`.
- **Scripts group review, round 2:** 0 high, 2 medium (a ticket parked after its run ended loses its copies; the settings backup is made while holding the write lock, so other programs' saves are refused more often than before), 7 low. 332 and 333 met; 325 met on stand-ins; 324 partly. 213 of 213 tests. Last fix round sent; then rerun `review-325/` and `review-325b/` and merge.
- **SPB-311's run 2 of 3 failed too** (14:38), the same line-up test only (drift 0.144 s against 0.1). It would block this release as well. Josh asked again whether to reopen SPB-330. Run 3 started 14:38.
- **329 + 323 last fix round** (3f5a9394, 6491696e). Orchestrator reran both reviewers' probes (scratchpad `verify329/`): all hold (525 of 525 writes kept with 194 processes killed; two subagents blocked once each, then let go; timed-out write held; ordinary write clears at once on 11.12.6, 11.15.0, 11.17.0), except after-tool with slow checks and a held lock: 26 to 33 s against its 30 s limit at 100% CPU. Sent back for that alone. The seven files the agent skipped, and set-aside, are running.
  Fragment change: "One that timed out, or was stopped or declined at the permission prompt, counts as on its way for 20 seconds after that; one whose return was never noted, for 50 seconds. One that a hook refused holds nothing up." and "each is stopped once for it, then warned".
- **329 + 323 accepted** (51a6db6b: the slow case 22.3 to 22.4 s, three runs by the orchestrator at 97% CPU; was 26 to 33). The seven files not rerun by the agent pass (127 of 127); set-aside still running. Merged into branch `integrate-2026-12-28` (worktree of that name), **not** main: main waits for SPB-311's run 3. Full tests run on the integration branch, then main takes it.
  Fragment, add: The hook after an error check ends in time on a busy machine, also with many documents on the list. Before, it could go over its 30 seconds, and its answer was lost.
- 15:39: SPB-311's session stopped its run 3 and freed the screen and main for this session. SPB-330 waits for Josh's answer. SPB-316 has the screen first; 317, 328 and 325 follow.
- **329 + 323 merged into main** (the integration branch is gone, not needed). Set-aside 56 of 56 too.
- SPB-328's code (521a6c78) in its first fresh review before its live run, probes in `review-328/`. Scripts group's last fixes are committed (2249c34b, 415ba15f, e660de4a), report to come.
- **325 + 324 + 333 + 332 merged into main** (7dde970f; branch head 12fea931). Agent: 226 of 226 on the files it touched. Orchestrator reran the reviewers' probes (scratchpad `verify325/`): parked and resumed tickets keep their copies; 0 of 25 overlapping starts lost a record; no run of the settings script failed (0 of 167), other programs' saves refused 0.15 (delete) and 0.21 (WAL) per run, the old script 0.27 and 0.42.
  **325's live try is still queued** and uses worktree `agent-a7b3595b6463a6998`: keep it. Result goes to `spb-325-evidence/live-11.17.0.txt`.
  Fragment: (1) Studio Pro's debugger error box ("An error occurred while communicating with the debugger") is now closed by `run-app.ps1`, `close-app.ps1`, `commit.mjs` and `revive.mjs`, and they say so. No other Error box is touched. `revive.mjs --no-force` only names it. A stop that another window gets in the way of, or that runs out of time, now says whether the app stopped, or that it isn't known. (2) Copies in `session-starts/` and `session-set-aside/`, and old entries of `session-starts.json`, are removed 90 days after they were last kept, at the next recorded start of the app; nothing goes that an unfinished ticket (parked, stopped and abandoned ones included) or an uncommitted change may need; a damaged file keeps everything, and a note names it. (3) `set-mcp-port.mjs` and `set-run-config.mjs` wait up to 10 s while another program writes Studio Pro's settings, then say what holds them up and change nothing; the backup is complete in WAL mode too. (4) The approval page's browser tests run with the screen-demo's own Playwright instead of being skipped. *Must do:* nothing.
- Merged code on main: 86 of 86 and 87 of 87 in the main test files of both groups. Pushed.
- **328 review, round 1:** 2 high (the save step has 15 s to reach the Commit menu and a busy machine uses that up; `vc.mjs` tells Claude to save a person's unfinished work right after saying to ask), 1 medium (errors reported during the save step don't stop `vc.mjs`'s commit), 5 low. #1 not shown live, #2 not met on the `vc.mjs` route. Held: no double commit, no wrong app, 0.9 ms with nothing noted. Sent back before its live run; told to merge main first. Its hook limit goes from 120 to 235 s: look at that again before merging.
- 325's live try on 11.17.0 (16:02): three starts and stops, close, all normal; the debugger's box never came up, so closing it is shown on stand-ins only. Evidence `spb-325-evidence/live-11.17.0.txt`. Its worktree can go.
- **316 reported** (dcbaa3a7). Fresh review running. Live: 11.16.0, 11.17.1 and a new local app on 11.18.0 (Blank template, local bare remote): compiled, `mx check` 0 errors, endpoint 200 with its password and 404 without. Not shown: a Claude session following the starter end to end; Portal or Team Server.
  Starter fragment: *Must do:* nothing; the starter only sets up new apps. *Changed:* where the Studio Pro connection can compile Java (11.16.0 and later), Claude makes, codes and compiles the starter's three Java actions itself, before Josh's first sitting, which no longer lists them. On older versions Josh's steps A4 to A6 are unchanged.
  Suite fragment: *Docs:* Claude making a Java action is now proven on 11.16.0 and 11.17.1 too, and `read-unit.mjs --ids` gives the full id a type parameter needs. Starter still needs suite 3.6.0 or later.
  On disk, deletable at the end: `C:\Users\josh52\Mendix\spb-316-new-app-proof`, `spb-316-new-app-proof-remote.git`, and its model token file.
- **316 review, round 1:** 0 high, 2 medium (`unattended-run.md` still gives Java actions to Josh; the page's proof names a flow a real setup doesn't have), 6 low. #1 and #2 met; **#3 not shown as worded** (no Claude session ran the starter): at closing, split it into a ticket with the trigger "the next real new app". Sent back.
- **316 fixes read by the orchestrator, merged into main** (295528d7). 45 of 45 starter and doc tests. Not run live: `--restart` on that start, the `run-app.ps1` route, the two new unit tests. **The starter's lowest suite version goes up to the coming release** (3.6.0's docs contradict the new page).
  Fragments, replacing the first: Starter: *Must do:* nothing; the starter only sets up new apps. Needs mendix-agentic <coming release>. *Changed:* where the Studio Pro connection can compile Java (11.16.0 and later), Claude makes, codes and compiles the starter's three Java actions itself, before Josh's first sitting, which no longer lists them. If one is refused, only that one goes to Josh. On older versions his steps A4 to A6 are unchanged. Two new first unit tests prove the root address and the object key actions. *Fixed:* on a connection without `execute_handler`, the setup steps for the Java files name the script that can start the app there. Suite: *Docs:* Claude making a Java action is now proven on 11.16.0 and 11.17.1 too, and the list of what the connection can't do says so. `read-unit.mjs --ids` gives the full id a type parameter needs.

## 17:45 SPB-317 and SPB-318 reported, in review

- Branch `spb-317-page-guard`, f5772440 (317) and 465eb0a2 (318); base e9e3bc47. Fresh review started. Not merged.
- Not shown: a changed role reported by `role-visibility.mjs check` on a rebuilt app (unit test only); 11.12.2 not run; whole-value writes to texts other than the page title are only reported afterwards; title changes by script on 11.17+ aren't checked for dropped languages.
- Changelog fragment (final unless the review changes it):
  > **Pages changed with `ped_update_document` are now watched (SPB-317).** The suite keeps the page before the write, reports what was lost after it, and can put it back: address, roles, class, pop-up size, name and title languages included. `role-visibility.mjs check` covers these pages. It adds about 2 s to each such write on a page, and about 0.1 s on other documents.
  > **A write that would drop a language from a page title is refused (SPB-318)**, by `ped_update_document` or `pg_patch_page`, with the languages named. Set `/title/translations/<n>/text` instead.
  > Nothing to do in a project.
- To file: (1) `ped_delete_document` (11.16+) is missing from the write tools list and the hook matchers, low; (2) undoing a `pg_patch_page` write with a whole-page replace on 11.12 to 11.15 can lose the title's other languages without saying so.
- SPB-328: more commits after the review (head 03fe094c); a last live run on 11.15.0 is going since 17:37, report not in yet.

### First review of 317/318 (0 commits merged): 1 high, 2 medium, 1 medium/low, 5 low; 392 of 392 tests

High: a whole-page replace with `pg_patch_page` drops the title's languages with no word before or after, and `revert` calls it a match. Also: a script that sets the title (11.17+) isn't checked; `revert` misses an added language; settings outside the fixed list aren't mentioned. All sent back to the builder (fix round 1). Probes: scratchpad `review-317`.
SPB-318 criterion 1 is not met as worded until the high one is fixed.

## SPB-328 and SPB-327 reported, in second review

- Branch `spb-328-commits`, head 03fe094c (main merged in at 79f70b21). Not merged into main.
- Live on 11.15.0 and 11.17.0: commits after a model-service change land in 9 to 14 s; the old guard timed out at 30 s. Limit: with every core overloaded, 2 of 6 commits took over 30 s to answer, though both landed and were reported so.
- A person's unsaved work: refused by name on 11.17.0 with a real edit; on 11.15.0 with an unsaved document the suite had no note of (the simulated edit didn't take). A person's edit inside a document the suite also changed IS saved, and the answer says so.
- 327: Studio Pro's log shows its git push refused by the hook, then the commit on the local remote. Its built-in git library is the likely writer (inferred step): called alone it landed 5 of 5 without running the hook. A remote over the network not tried.
- Hook limit 120 to 235 s: worst case 45 s of checks, up to 125 s for the save plus lock waits, then the last checks. 26 to 42 s live.
- Changelog fragment:
  > **Commits no longer time out after a suite script changed an open document (SPB-328).** Before a commit over Studio Pro's connection, documents the suite changed are saved first, and the answer names them. If Studio Pro also has unsaved work the suite didn't make, nothing is saved and the commit is refused with the names. After such a change a commit takes about half a minute longer, up to about four minutes on a very busy computer. Projects need do nothing.

### Second review of 328/327 (03fe094c): 1 high, 3 medium, 6 low; 384 of 384 tests. Fix round 2 (last) sent

- High: a name ending in "Cancel" is cut, so a person's `ACT_Order_Cancel` is saved and reported as `ACT_Order`.
- Medium: with about 15 documents a window left open isn't noticed; the same cut leaves names out; an Error box after the save doesn't stop the commit.
- Criteria as reviewed: 328 #1 met at normal load only, #2 NOT met; 327 #1 not met as worded (the writer is inferred), #2 met for a local remote.
- The reviewer found the 235 s hook limit justified (worst case about 228 s).
- After this round I rerun the probes (`review-328b`) myself and merge.

## SPB-317 and SPB-318: fix round 1 done, second review started

- Head 4a1f5ac6 (a1fdc8ee merge of main, 871939f8 fixes, 4a1f5ac6 docs). Not merged.
- **Found live: on 11.12.6 and 11.15.0 EVERY `pg_patch_page`, even one on a widget's class, leaves the page title in en_US only.** The tool can't keep them there, so the hook says it before and the after-check prints the calls that put them back. 11.16+ refuses a write that drops one. 11.17.1 and 11.18.0: a script that sets `:title` drops them too; now refused.
- To file: titles already cut to one language by earlier `pg_patch_page` writes on 11.12 to 11.15 projects aren't found or repaired. Tell Josh (Titan Time 11.12.6, Ameristar and Talon 11.15.0 could have them if their pages have more than one language).
- Role check shown live on 11.15.0 after a rebuild. 11.12.2 not run. `designProperties`: named by tests only.
- Changelog fragment (REPLACES the earlier one):
  > **Pages changed with `ped_update_document` are guarded like the rest (SPB-317).** Before 11.17 such a write is kept before, compared after, put back by `page-guard.mjs revert`, and covered by `role-visibility.mjs check`. A written path the check can't compare is named.
  > **A page title keeps its languages (SPB-318).** A write that would drop one is refused with the languages named, whichever tool makes it, scripts on 11.17 and 11.18 included. Up to 11.15 every `pg_patch_page` leaves a title in en_US only: you are told before, and the check after prints the calls that put the rest back. Send those last. Nothing to do in a project.

### Second review of 317/318 (4a1f5ac6): 2 high, 3 medium, 5 low; 328 of 328 tests. Fix round 2 (last) sent

- High, both about how the hook knows the suite's own put-back (`keptTitle`): it lets a title write through on 11.16 that empties every language, and on 11.17/11.18 refuses put-back calls the suite printed itself.
- Medium: a write built from an older read drops a newer language unsaid; the put-back calls up to 11.15 can undo a wanted title change; a script removing a translation by its id gets no word.
- 317's three criteria met. 318 #1 NOT met, #2 met.
- After this round I rerun the probes (`review-317b`) myself and merge.

## SPB-328 and SPB-327: fix round 2 done, my rerun passed, merged

- Head 517a15c6. My rerun of the second reviewer's probes on it (scratchpad `verify328`): 16 of 16 save cases right, 40 of 40 timing cases, 15 of 15 names both ways, an Error box after the save stops the commit.
- Live on 11.15.0 and 11.17.0 with a real mouse edit: suite changed X, person X_Cancel: refused, naming only X_Cancel, edit still unsaved. X_Cancel changed by both: saved and committed in 9 to 13 s, the answer says any edit of Josh's is in it.
- **Known gap, accepted and in the changelog:** when the suite's document isn't open in a tab and a person has another one unsaved, the commit still waits 30 s and fails; nothing is saved and the answer names it. Same as before; the hold is the person's document, not the suite's. Looking every time would cost each such commit half a minute.
- 327 settled: the remote's log entries carry the library's empty message while git.exe's own push says "push"; library loaded throughout; two pushes on 11.17.0 watched with a longest gap of 59 ms.
- Final changelog fragment (REPLACES the earlier one):
  > **Commits no longer time out behind a document a suite script changed (SPB-328).** Before a commit over Studio Pro's connection, open documents the suite changed are saved first, and the answer names them. If Studio Pro also has unsaved work the suite didn't make, nothing is saved and the commit is refused, naming it. If Studio Pro shows an error there, the commit is stopped with its text. When a changed document is open in a tab, the commit takes about half a minute longer, up to about four minutes on a very busy computer. If none is open, a person's own unsaved document can still hold the commit for 30 s; nothing is saved, and the answer names it. Projects need do nothing.

## SPB-317 and SPB-318: fix round 2 done, my rerun passed, merged. All 11 are on main

- Head 7adee6cb. The hook now knows a put-back only by the exact call `page-guard.mjs revert` printed, for one hour (`.claude/state/page-put-backs.json`).
- My rerun of the second reviewer's probes (scratchpad `verify317`): findings 1 to 8 behave; put-back chains on 11.17 and 11.18 end with the title as it was. Finding 9 left alone (an id of another length was never seen on a page).
- Live this round: 11.18.0, 11.16.1, 11.15.0. By stand-in only: finding 7's warning, 11.17's put-back paths. 11.12.2 not run.
- Final changelog fragment (REPLACES the earlier ones):
  > - **Pages changed with `ped_update_document` are watched like any other page write** (SPB-317): kept before, compared after, put back by `page-guard.mjs revert`, and in the who-can-see-it check. This adds about 2 s to each page write; a `pg_patch_page` up to 11.16 takes about 1 s longer than before.
  > - **A page title keeps its languages** (SPB-318). A write that would drop one is refused with the languages named, a script's on 11.17 and 11.18 too; one taken out on purpose, by its number or id, is named. Up to 11.15 any `pg_patch_page` leaves a title in `en_US` only: you're told before it, and the check after it prints the calls that put the rest back, keeping any new words. A title that isn't plain text is refused there, on a new page too.
  > - **A put-back that `revert` printed passes these checks for an hour**, sent exactly as printed; after that, run `revert` again. Calls sent from a shell with `mcp-call.mjs` pass no checks.
  > - Nothing for a project to do.
- Next: full tests on main (three sets), release, close the tickets.

## Release 3.8.0 and starter 3.2.0: being tested (lock held, nothing pushed under plugins/)

- Full run 1 on c1e12608 (20:02 to 20:32): starter 32 of 32, tools 176 of 176, suite 2088 of 2089, 0 skipped. **The line-up test passed.** The failure: `combine-short` 42, "a commit that lands after its time-out": the stand-in's commit, sent off after 4 s, wasn't there within the 15 s look. Alone it passed 3 of 3. The answer given was the safe one (may still come, never commit again), and the wait isn't changed in this release. To file: that test depends on how busy the machine is.
- A fresh check of the notes against the code: nothing badly wrong; two docs and several notes put right.
- Full run 2 on the corrected commit started.
- Full run 2 on 247d3f14 (20:37 to 21:07): the same single failure, line-up test passed again. **Cause found, in the test only:** four tests of that file run at once in one process; the stand-in's late commit was a timer there, and a neighbour ("our fetch starts no clean-up") blocks the process (9.4 s measured), so the commit came after the 15 s look. SPB-328's new test in the file likely changed which ones overlap. With one forced 18 s block the old test fails with the same words and the fixed one passes (the commit now runs in its own process). No ticket needed.
- Full run 3 on the fixed commit started.

## Done (2026-12-28)

- **Released:** mendix-agentic 3.8.0 and mendix-starter 3.2.0, both on 22d8f141; `release` moved, both tags pushed. Full run 3 on that commit: 2089 of 2089, 32 of 32, 176 of 176, 0 skipped.
- **Closed:** SPB-316, 317, 318, 323, 324, 325, 327, 328, 329, 332, 333. **Filed:** SPB-334 (316's third criterion, on the next real new app), SPB-335 (a write held during a save can look saved), SPB-336 (find titles that lost languages on 11.12 to 11.15).
- **SPB-330 not reopened:** Josh didn't answer; the line-up test passed in all three full runs, with nothing else running.
- Worktrees, branches and the SPB-316 test app removed.
