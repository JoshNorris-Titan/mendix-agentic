# Portal work without Josh: running notes (2026-12-23)

Approved 2026-12-23: "approved, go with all your recommended answers" to `spb-263-autonomous-plan.html`. In short:
restore trial now with his typed yeses; release risky actions tried only against a stand-in, marked so; Titan Time Development: one harmless
setting changed and put back, with a stop and start; one throwaway Mendix project "SPB Portal Test"; the token's permissions are found out by trying;
SPB-271 lookups only; SPB-272 cancelled; SPB-277 waits; each part is released once its tests and review are clean.
Nothing on Production, nobody's access to a real project.

| Step | Ticket | Where | State |
|---|---|---|---|
| 1 | SPB-267 | this branch, 3.4.0 | trial: backup "Trial 2" 2b0d2f72 made; restore planned |
| 2 | SPB-268 | agent worktree | building |
| 2 | SPB-269 | agent worktree | building |
| 2 | SPB-280 | agent, read only | investigating |
| 3 | SPB-270, 271 | - | after step 2 is merged |
| - | SPB-272 | - | cancel |
| - | SPB-264 | - | close with what the real tries show about the token |

Backups to delete after the trial (typed yes each): "Trial" 233a9335, "Trial 2" 2b0d2f72. Downloaded file: `Mendix backups\Titan Time\Development 2026-12-23 1724 233a9335.tar.gz`.
End list for Josh: delete "SPB Portal Test"; a change to someone's access; anything else not tried for real.

## Reports received (after the plan was approved)

**SPB-280 (investigation, agent aac796354133a905d), done; its report, not checked by the main session.**
- The box did appear. Claude Code's record: accept, `user_temporary`, once. Workflow's time record has input for session 91 at 17:27:01.833 UTC, 5 ms before the command started. Key or click, and whether it was meant: not recorded. Not reproduced.
- Ruled out by it: Workflow's hook answer, the auto mode classifier, the `Bash(cd *)` rule, the compound or background command.
- To file: (1) P1 git commands that discard work need a typed yes; (2) P1 pre-write and builder-scope checks that time out or crash deny instead of ask, incl. "not proven current"; (3) P3 run/stop app deny instead of ask; (4) Workflow app's own repo: a click that enters a pane must not answer a box, log the kind of input; (5) P2 test whether an accepted prompt suggestion counts as a typed yes.
- "Cause not known" in SPB-279, SPB-280 and the 3.3.1 changelog needs updating.

**SPB-268 (agent ab1d98cd0e431088f), built, commit 813c384e, branch worktree-agent-ab1d98cd0e431088f, not pushed.**
- Its tests: portal 72/72 on the final code. Whole suite not run. No-context review started.
- Real tries still to do (allowed: one harmless setting changed and put back, stop and start; scaling only against the pretend Mendix; webhooks need his typed yes, so they stay untried). Read first whether a masked constant comes back as stars.
- Changelog: "What a project must do" mentions `mx:webhook:write`. Fragment is in the agent's report (transcript).
- To file: starter `environments.md` still says Portal changes are always Josh's; one shared register table reader; relax needless warnings after the real tries.

**SPB-267:** restore code 62ec3605ccac still waits for his typed yes; nothing sent.

**SPB-269 (agent a61e1139ff841d73e), built, commit c346106d, branch worktree-agent-a61e1139ff841d73e, not pushed.**
- Its tests: portal, core and hooks 132/132 after the commit. Whole suite not run. No-context review started (SPB-268's review runs too).
- Delete words: `delete <exact name> <first six>`. Creating a project needs no typed yes; every access change and the delete do.
- Allowed real tries: `people` on Titan Time (read), create "SPB Portal Test" with a free app. Left for Josh: the delete, a change to someone's access. Never change the technical contact.
- Merge with SPB-268: both touch portal-actions.mjs, portal.mjs, portal-access/SKILL.md, scopes.md, README.md.
- Release: starter needs its own version and the dependency on the new suite version. Fragments are in the agent's report (transcript).
- To file: add someone by picking from Josh's other projects (needs a decision); `access` reads only the first page of permissions.

**SPB-268 first review (of 813c384e): 1 high, 3 medium, 7 low.** All sent back to the builder, fix round 1 of 2. High: `--setting <name>` never works from the command line. Medium: jobs can start on real people's data without a typed yes (event on, restart, scale); a secret in a Mendix-hosted address is shown; the register line prints a hidden value. Probes: scratch `review268`. After the fixes: fresh review, then merge.

**SPB-269 first review (of c346106d): 0 high, 2 medium, 8 low.** All sent back to the builder, fix round 1 of 2. No way found to run an access change or a delete without the typed words, except a contrived form-feed message (3.3.1 has that hole for `yes` too, reproduced only halfway). Medium: a project can be made twice from one folder; the team can't be changed on a project another company owns. Open for the real service: does Mendix refuse `canManagePrivileges` from anyone but the technical contact? Probes: scratch `review269`. After the fixes: fresh review, then merge.

**SPB-270 and SPB-271 started early, in parallel (Josh, 12:5x: "feel free to use multiple agents simultanously in worktrees when you can").** Both build on 597556b1; expect small conflicts in portal-actions.mjs, README.md, scopes.md and portal-access/SKILL.md. Merge order: 268, 269, 271, 270. SPB-280's follow-ups are filed (the four after SPB-280, less the one for the Workflow app's own repo).

**SPB-268 fix round 1 done: 54fc8213.** Builder: all 11 fixed; portal 83/83, core 16, hooks 43, runbook 18, settings and texts 19. Second no-context review started (597556b1..54fc8213).
- First real check on Titan Time Development: does Mendix give null for blank constants? Then every settings change there would be refused.
- check-register may list differences it used to skip (put in the changelog; new lines in the agent's report).
- To file: cloud-deploy restarts the app without asking on an environment that holds Production's data.

**SPB-271 (agent aeed816faa7b2944a), built, commit 8089d09b, branch worktree-agent-aeed816faa7b2944a, not pushed.** New skill company-lookup, six reads, no writes. Its tests: 144/144 and 134/134. No-context review started.
- After the review: try the five unproven reads on the real token (reads only; the commands are in the agent's report), then correct the skill's table.
- Merge: it also changes the `read` command in portal.mjs (show/refused/unproven fields). Conflicts possible with 268, 269, 270.
- Changelog text and a research-notes line are in the agent's report. Category reads need `mx:app:categories:read`.

**SPB-269 fix round 1 done: c1e2c68d.** Builder: all 10 fixed plus the 403 point; portal, core, hooks, texts and settings 163/163. Second no-context review started (597556b1..c1e2c68d).
- Its slip: one test run wrote four `planned.*.name` notes in the real `%LOCALAPPDATA%\mendix-agentic\portal-yes`; it says it deleted only those.
- Real tries: "(you)" won't show on SPB Portal Test (only one member); it should on Titan Time. Leaving out `canManagePrivileges` must not turn it off (an access change, so Josh's).
- Changelog: one more line on the deletion bullet (agent's report).

**SPB-270 (agent adb8d586e835dd382), built, commit 2007eea8, branch worktree-agent-adb8d586e835dd382, not pushed.** New skill feedback-and-stories. Its tests: 177/177 and 104/104. No-context review started.
- Real tries after the review: `look.mjs feedback --all` on Titan Time and `read epics` on Purchasing (reads). Writes only on SPB Portal Test: a feedback status, a story, an epic. Deleting an epic needs his typed yes, so it goes on the end list.
- Biggest unknown: the address for changing a feedback status is inferred from an error name in the docs.
- Merge: lib/portal.mjs (`file()`), and the list of changes in test/portal.test.mjs, will conflict with 268 and 269.
- Limits to state: Mendix's API can't delete stories, change tasks, or put a story in an epic. For Jira, only the skill text makes filing wait for his yes.
- To file: `portal.mjs read feedback` still prints names and e-mail addresses.

**SPB-271 first review (of 8089d09b): 0 high, 5 medium, 8 low.** No way found to write. All sent back, fix round 1 of 2. Main ones: the audit log's free text still shows names, IP addresses and values it says are hidden; a reversed date range and unknown answers look like "nothing found"; a 401 points to an Admin instead of the token. Asked: leave the free text out by default. Don't run its audit-log read on the real token before that fix. Probes: scratch `review271`.

**SPB-270 first review (of 2007eea8): 0 high, 5 medium, 14 low, plus test gaps.** All sent back, fix round 1 of 2. Main ones: an unclear answer says no story was added; a description holding only a picture is overwritten without the typed yes; sender names hidden only in the exact spelling; a wrong link could delete another epic of the same app; the yes for feedback-based items depended on Claude passing a flag. Probes: scratch `review270`.

**SPB-271 fix round 1 done: 1d143675.** Builder: all 13 fixed (11 fell away with 1); its tests 152/152. Second no-context review started (597556b1..1d143675). The main session is trying the lookups on the real token from Titan Time (GET only; output in scratch `reads271`).

**SPB-271 real reads, from Titan Time, 13:26 (GET only, code 1d143675).** To send to the builder with the second review's findings:
- Works for a non-Admin: audit log, plain and with days (it is the company's log: 972 lines, last week 112); catalog list and paging (69 applications).
- Fails: `--find` sends `q`; Mendix 400 says the parameters are ownerId, resourceId, resourceType, resourceName, externalService, userAccountEmail, eventDescription, from, to, limit, page, sortBy, sortOrder, eventOutcome. `--on` not settled (sent in the same request).
- The kind of thing is missing from every line looked at. `--text yes`: version numbers are hidden as addresses, as the builder warned.
- 14 to 19 September gave no lines and no total: whether older lines can be reached isn't settled (the plain list's first line is 25 September).
- catalog-search "Customer" found 0, though CustomerSalesApp is registered; with --type OData 0 too. Catalog entry, categories and category values not tried yet.
- Titan Time Development was deployed today at 16:22, 16:53 and 17:57 UTC under Josh's account; the last is build 2.6.76, before the Trial 2 backup (18:18 UTC). Someone or another session is working there.

**SPB-268 second review (597556b1..54fc8213): 0 high, 5 medium, 8 low.** All sent back, fix round 2 of 2 (the last). With it goes the deploy gap (SPB-285).
**Real reads on Titan Time Development, 13:28 (GET only):** of 47 constants 3 are empty and one has no value field at all, so 54fc8213 would refuse every settings change there. No tags (`[]`), no webhooks; the scale is visible (1 instance, 1138 MB).

**SPB-269 second review (597556b1..c1e2c68d): 0 high, 2 medium, 8 low.** All sent back, fix round 2 of 2 (the last), except the starter's dependency version, which the main session sets at release. Main ones: two creates at the same moment make two projects; a settings file in the new folder blocks creating. No way found past the typed words, short of deliberate evasion.

**SPB-271 second review (597556b1..1d143675): 0 high, 2 medium, 10 low, plus the real results.** All sent back, fix round 2 of 2 (the last). Further real reads (13:33 and 13:41): `--on Environment` works; the catalog search covers services, not applications ("Time" found 4); a catalog entry opens for a non-Admin; the company has no categories.
Acceptance of Titan Time got build 2.6.76 at 19:30 UTC under Josh's account, not by this session. Development is unchanged since the Trial 2 backup, as far as the audit log shows at 19:41 UTC.

**SPB-270 fix round 1 done: af9c5f5d.** Builder: all 19 fixed, 183/183. Second no-context review started (597556b1..af9c5f5d).
**Real reads, 13:43 (GET only):**
- Purchasing: 11 epics, each with only a short `epicId` of 8 characters, no long ID and no labels. So changing or deleting an epic can never work as built: ask the builder to take both out, with the reason in the skill. 82 stories read. Labels: none; `--offset 100` is accepted.
- Titan Time: 120 feedback items (New 34, Closed 21, Fixed 65), so the first status is "New" and items have numbers. Screenshots arrive as real pictures. The pictures saved for this try were deleted.
- Also seen: the sender-name hiding takes parts out of the app's own web address.

**SPB-268 fix round 2 (the last) done: 79833f44.** Builder: all 13 fixed, SPB-285 (deploy asks on real data) included; portal 97/97, core 16, hooks 43, settings and texts 19, cloud 18. Final changelog text is in its report. A last no-context review of 54fc8213..79833f44 started: only a high or medium finding sends it back; the rest is stated as limits or filed.
- Merging: givenReal, realData, realSays and REAL moved to lib/portal-deploy.mjs; portal-backups.mjs no longer exports givenReal (check with SPB-269).
- The real settings try (one harmless setting changed and put back, stop and start) waits until the restore has run or its code has expired (20:21 UTC), so the two don't mix.

**SPB-269 fix round 2 (the last) done: 6359c6cd.** Builder: nine of ten fixed; the tenth is the starter's dependency version, set at release. Its tests 194/194. Final changelog texts for both plugins are in its report. A last no-context review of c1e2c68d..6359c6cd started, same rule as for SPB-268.
- Merging: planning now writes a note in `%LOCALAPPDATA%\mendix-agentic\portal-yes`, so SPB-268's and SPB-270's tests need LOCALAPPDATA pointed at a temp folder.
- To see on SPB Portal Test: whether a new project's details list its members, and what the hosting look answers for a project without an environment.

**SPB-270 second review (597556b1..af9c5f5d): 0 high, 3 medium, 6 low.** All sent back with the real results, fix round 2 of 2 (the last). Decision: epic-change and epic-delete are taken out, since the real list has no long ID; so nothing of SPB-270 needs a typed yes to delete an epic any more.

**SPB-271 fix round 2 (the last) done: ad1dbf95.** Builder: all 12 fixed plus the real results; 158/158. Final changelog text is in its report. A last no-context review of 1d143675..ad1dbf95 started, same rule as for SPB-268. The four unsettled lookups are being tried on the real account (scratch `reads271`, r1 to r6).

**SPB-268 final review (54fc8213..79833f44): 0 high, 3 medium, 7 low.** No change found that skips a typed yes. Because of the mediums (numbers with a secret's name shown; two false success lines) one small targeted fix went back, all ten points. The main session then checks that diff and its tests itself and has only that diff reviewed.
**SPB-271 real tries (14:12, ad1dbf95):** `--find` works, on part of a description (6 lines for "backup") and on a whole one (3); `--page 2` works; the type filter works ("Time": OData 0, REST 4, together the 4 without a type). The kind of thing sits in `event.resources[].resourceType` (a list, not `resource`), and names and descriptions are there too: a small fix to send with its final review.

**SPB-271 final review (1d143675..ad1dbf95): 0 high, 2 medium, 7 low.** One small targeted fix went back with the real results (kind of thing in `event.resources[]`; an IPv6 address with a dot stuck to it is printed with --text; a full page without a total). Then only that diff is reviewed.

**14:22: the restore code 62ec3605ccac expired unused; Josh hasn't typed a yes.** He was told; no more asking until he brings it up. 3.4.0 (backups) stays unreleased: he approved it only if the trial works. Open: how the other four parts could go out without the restore.
**SPB-269 final review (c1e2c68d..6359c6cd): 0 high, 2 medium, 8 low.** One small targeted fix went back, all ten points (a PowerShell line end gets the words past the command guard; a name freed when Josh is only off the team). Then only that diff is reviewed.

**Release plan without the restore trial:** the four parts go out without SPB-267: its skill and all backup actions are left out of the release (they stay on this branch) until Josh's trial has worked. Texts in the other parts that point to cloud-backups must be adjusted for that release.
**SPB-270 fix round 2 (the last) done: efe71813.** Builder: all ten fixed, epic-change and epic-delete taken out, 195/195. Final changelog text and the list of real tries are in its report. A last no-context review of af9c5f5d..efe71813 started, same rule as the others.
- Tries that write go on SPB Portal Test only; two of them (writing over a description, a story from feedback) need Josh's typed yes, so they go on the end list.

**SPB-271 small fix done: dba43da3.** Builder: all nine and the real-account points, 160/160. Final changelog text is in its report. That one commit is being reviewed; the kind of thing is being confirmed on the real account (scratch `reads271`, f1 to f3).

**SPB-271 confirmed on the real account (14:38, dba43da3):** the kind of thing shows; lines whose `resources` is empty say it is missing (13 of 39 on page 3). No e-mail or IPv4 address in three lists, one with --text yes.
**SPB-269 small fix done: 226f2881.** Builder: all ten, 196/196, changelog unchanged. That one commit is being reviewed. `people` on Titan Time is being tried (GET only).

**SPB-271 is ready: dba43da3.** Check of the last commit: 0 high, 1 medium (a test gap only), 9 low. At integration the main session adds the missing test (an e-mail address in resourceType must not print) and merges repeated kinds; the rest are small limits on wording and odd answers.
**SPB-269 `people` on Titan Time (real, GET only):** 8 members, roles and rights per environment; Josh marked "(you)" once in the team.
**SPB-270 final review (af9c5f5d..efe71813): 0 high, 3 medium, 9 low.** One small targeted fix went back, all twelve points. Then only that diff is reviewed.

**SPB-269 is ready: 226f2881.** Check of the last commit: 0 high, 0 medium, 5 low. At integration the main session fixes the comment for a mistyped 12-character code and the "ask for the environment by itself" advice, and adds the missing test for running a create after a cut-off try; findings 2 and 3 are stated as limits. Next: the real create of SPB Portal Test.

**SPB Portal Test made for real, 14:58 (20:58 UTC), with 226f2881.** Project 3953068e-4a01-41c8-b3dc-64c1565da6a2, free app https://spbportaltest-sandbox.mxapps.io, workspace C:\Users\josh52\Mendix\spb-portal-test-proof. Took 5 seconds; plan, job, project, environment all as built. So the token may create projects.
- A second create of the same name from there is refused, naming the project. `people` shows Josh as the only member; permissions of a free app answer 404 (`people` says "couldn't be read": wording could be kinder).
- It has no Epics board and no feedback, so stories and feedback can't be tried there until Josh switches the board on in the Portal: goes on the end list.
- A comma in the description is refused, as documented.
- Delete: needs a linked checkout; then his typed words.
**SPB-268 small fix done: d09f594e.** Builder: all nine, portal 101/101, others pass; changed changelog lines in its report. That one commit is being reviewed.
- The test project's checkout is cloned to spb-portal-test-proof\main and linked. `plan project-delete` works there (nothing sent; its code runs out in 2 h, so plan it again when Josh is back).
**Real settings try:** CommunityCommons.MergeMultiplePdfs_MaxAtOnce on Titan Time Development, to 11 and back; planned with d09f594e, run only after its check is clean. Mendix's real type name for true/false is `_Boolean`; the code handles it.

**SPB-268 tried for real on Titan Time Development (15:07 to 15:12, frozen copy of d09f594e in scratch `frozen268`).** Checked first that Mendix returns real secret values, not masks (yes/no only, none printed).
- settings-change 10 -> 11: DONE, all other settings as they were. app-stop: DONE in 13 s. app-start: DONE in 1 min 48 s, site 200. settings-change 11 -> 10: DONE. app-restart: running when this was written; see below.
- Development got build 2.6.77 at 20:11 UTC, after the Trial 2 backup, not by this session. So the Trial 2 backup is one build behind: a new restore trial needs a new backup.
**SPB-268 last check (79833f44..d09f594e): 0 high, 2 medium, 8 low.** A few more small fixes went back, with one for backups (restore and emptying must go by the environment's own status, not the list).
**SPB-270 small fix done: e6bb4f14.** Builder: all twelve, 207/207. That one commit is being reviewed.

**Integration (15:20):** SPB-269 (226f2881) and SPB-271 (dba43da3) are merged into this branch, which holds everything, backups included. Tests: portal 16, project 40, company 23, deploy 26, backups 17, core/hooks/settings/texts 78, all pass. Still to merge: SPB-268's and SPB-270's last commits, and small leftover commits from the 269 and 271 builders. For the release: a separate branch from this one with one commit that holds back SPB-267; that commit is reverted when the restore trial has worked.
app-restart on Development: DONE in 1 min 46 s; the setting is 10 again and in effect; evidence in spb-268-evidence, spb-269-evidence and spb-271-evidence.
**SPB-268 (94321018) merged.** Its last commit goes to the combined review, not a review of its own. Tests on 268+269+271 together: portal 16, environment 40, project 40, company 23, deploy 31, backups 18, core+hooks 59, settings/texts/cloud 33: 260 of 260.
**SPB-270 check of e6bb4f14:** 0 high, 1 medium (e-mail address with a digit right behind it shows), 9 low. Seven points went back to its builder. Waiting for: 269, 270 and 271 leftovers.
**Release step prepared (15:55):** 269's last commit 1f326133 merged. `planning/tools/spb-267-hold-back.mjs` leaves backups out (skill, 5 actions, 8 parts, texts); a dry run on a copy passed 228 of 228. The changelog draft for 3.4.0 (four parts, no backups) is in the scratch folder as `changelog-new.md`; backups become the release after it. Waiting for 270 and 271's leftovers, then: merge, whole suite, combined review, release.
**Release branch `release-portal-3.4.0` (15:55):** all four parts, minus backups (deaad5c4 and a3333071: revert both on the backups branch after the trial). Combined review of bcceee9b: 0 high, 3 medium, 5 low; fixed in 00785bf8 and a3333071 (a plan names the project, unhosted projects work, plain feedback read hides people, texts about Production's data). Left as is: replacing a hidden secret outside Production doesn't ask (Josh's rule: only Production, lost data, access); small unused leftovers. A second check of the fixes is running.
Tickets: 264 and 280 done, 272 cancelled, 285 waits for 267, 268 to 271 and 286 in review until the release, 287 to 291 new.
**RELEASED (16:14): mendix-agentic 3.4.0 and mendix-starter 3.1.0, commit 21f5d5dd** (main, release and both tags checked with ls-remote). Whole suite: 1,621 tests, one failure (a liveness check the input-lock test misread, rewritten), rerun clean. Second check of the fixes: 0 high, 1 medium, 4 low; the medium and three low fixed with tests in 21f5d5dd (not reviewed again); raw 404 wording for webhooks on an unhosted project left as is.
Tickets 268, 269, 270, 271 and 286 done. Open in the epic: 267 and 285 (restore trial), 287 (tries with Josh), 277, 281 to 284, 288 to 291.
Backups go back on branch `worktree-spb-267-cloud-backups`: merge main, revert a3333071 and deaad5c4, version 3.5.0.
The trial hooks in this worktree's settings.local.json stay until the restore trial.

**Second autonomous part (evening, Josh: "go ahead and do all of this in an autonomous session").** Branch `spb-281-safer-yes` from main 0dad215b, becomes suite 3.5.0; backups then become 3.6.0.
- Four merged builder worktrees removed (268 to 271).
- SPB-288 to 291 (branch spb-288-portal-small, last 8c681080): two reviews, nothing high, fixes in; merged. Real reads on Titan Time: `access`, `people` (8 people, no false warning), `person-find` (17 projects) work. SPB-288's decision was taken as the cautious default, not answered by Josh: only a person he names, never other projects' names or teams.
- SPB-283: an accepted suggestion very probably counted as typed. Tried: the hook's prompt_id equals the transcript's promptId, the entry is there at PreToolUse. Fix with SPB-281's builder.
- SPB-281, 282, 284, 283: being built in one worktree (spb-281-hooks).
- Workflow app: `C:\Users\josh52\code\workflow-stray-input`, branch stray-input-guard, local only. A review found a double click still got through; fixes under way. Never deploy it from here: it ends the sessions on the machine. Josh ships it by saying "commit" there.
- A reviewer's probe ran `git fetch` against Mendix's real git server with a made-up app id; sign-in windows opened and it stopped them; nothing pushed.
- Still only Josh: restore, the deletes, the access change.
**RELEASED (evening): mendix-agentic 3.5.0 and mendix-starter 3.1.1, commit c8a6225e** (main, release, both tags checked). Full run on e436f19c: 1,703 tests, 1,695 pass, 7 skipped, 1 failed: side-by-side.test.mjs still expected the order SPB-256 had changed on purpose; test corrected, passes. The last review round's commit (3315a127) was checked by 36 everyday commands of the main session and by the tests, not by another reviewer. A real throwaway session showed the shipped guard refusing a git restore.
SPB-281 to 284 and 288 to 291 done. New: SPB-295 (typed yes live, with Josh), SPB-296 (Monitor tool).
Backups branch: 3.5.0 merged in, now 3.6.0 (not released), 418 affected tests pass. The starter's page names cloud-backups there; the starter needs its own version and changelog line at that release.
Workflow app: stray-input-guard, 5 commits, last 3d6001f, 964 tests pass, two reviews; not pushed or deployed.
Restore trial: backup "Trial 3 for SPB-267" 6a493dad-c4d2-4e89-a36d-0c56403ff703 of Titan Time Development, build 2.6.77.d32e3567. Restore planned; waits for Josh's words. Afterwards three trial backups to delete, a yes each, and the automatic ones made before a restore.
**Restore trial, first go (02:37 UTC):** Josh typed the yes for plan c884c659874d. Not noted, nothing sent: this session, open since 12-22, never runs the UserPromptSubmit hook that was added later; a fresh session does (debug log). Not worked around. He closes and resumes the session, then types it again; the plan lasts until about 04:31 UTC. Ticket SPB-297.
