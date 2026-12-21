# Orchestration, 2026-12-17: all open bug tickets

Session on studio-box-2. Josh's answers: SSH to both machines (the laptop works; studio-box-1 refuses this box's keys, so it
gets copy steps instead); Titan Time may be closed normally and reopened if nothing is unsaved, never forced; one suite
release at the end, moving `release`; Talon Scheduler gets its own review port, committed and pushed.

Known before the start: 2.34.2 is the released version. SPB-173 (reel encoder thread count) already fails on main.

## Wave 1

| Agent | Tickets | Where | Studio Pro |
| --- | --- | --- | --- |
| gates | SPB-112, SPB-140, SPB-148 (suite part) | worktree | none |
| reads | SPB-133, SPB-135 | worktree | after the openers lane: read-only on the 11.12.6 throwaway |
| opener | SPB-120, SPB-144 | worktree, plus C:\Users\josh52 on studio-box-2 | second lane: Titan Time and the throwaway, 11.12.6 |
| commits | SPB-150, SPB-190 | worktree, proof copies | first lane: throwaway-b 11.12.6, an 11.12.2 proof copy |
| laptop | SPB-149 | laptop over SSH | none |

One Studio Pro lane at a time: the box has one desktop, and the window scripts need it.

The orchestrator does Talon Scheduler's port setting itself (SPB-148), then the merge, release and close-outs.

## Log

- Talon Scheduler's reviewPort is 8812 (its own commit, pushed). Its laptop forward (18810 / 28810 -> 8810) still points at the old port: see the final report.
- Baseline on main (5e0a786) while the agents started: 934 tests, 922 pass, 3 fail, 3 cancelled, 6 skipped. All six non-passes are screen-demo
  video tests timing out at about 240 s under load (helpers page, tutorial, Playwright lag, subtitles, finish() MP4, cut vs subtitles).
  Re-run them alone before merging.
- SPB-149 (laptop sb-run.ps1): fixed and installed by its agent (backup C:\Users\Josh\sb-run.ps1.2026-12-17.bak); fresh review running.
  Follow-ups: what wrote to stderr on 2026-12-11 is still unknown; sb-run's own exit code is always 0; optional UTF-8 output over SSH (needs Josh).
- SPB-149 review 1 (fresh reviewer): both criteria met. Sent back: (1) the time limit no longer stops the script if sb-run dies,
  (2) a missing or unparsable script reports exit 0, (3) a child holding the log leaves it in %TEMP%, (5) one failed Task Scheduler
  query ends the wait. (4) a task that never starts waits the full timeout: known limit, not a regression. Fix round 1 running.
- SPB-112 / 140 / 148 (suite part): branch worktree-agent-a5eb59b924a033910, commits 2d94e69 (112), 69eb5a1 (140+148). Fresh review running.
  Release notes: remove the 2.27.0 known-limit sentence (CHANGELOG lines 335-336); starter's scaffold-workspace doc changed, so the starter needs a note.
  Follow-ups to file: setup.mjs re-run drops autonomous keys it doesn't write (reviewLink, runConfiguration); decisions-file suspect check reads only
  "tier ... logic" in that order; spb-1115-proof still has Ameristar's ports and spb-072-proof Titan Time's 8811 (retire or re-port).
- SPB-112/140/148 review 1: criteria met (CHANGELOG parts are the release's). Sent back (fix round 1): self-clash under other path
  spellings (realpath), concurrent setups sharing a port, BOM entries skipped, NFKC + re-tiered suspects, docs vs the word rule,
  tests reading the real LOCALAPPDATA. Mine: the proof copies spb-1115-proof (Ameristar's 8810) and spb-072-proof (Titan Time's 8811)
  will make the doctor warn on every upgrade on this box (and likely the laptop's *.moved-2026-12-09 backups) -> ticket / tell Josh.
  Known limits to document: Cyrillic look-alikes; mixed tiers naming no logic word. Follow-up: prune the machine list.
- SPB-149 fix round 1 done (sb-run.ps1 SHA AD36AEC3...F73F; r1 backup sb-run.ps1.2026-12-17-r1.bak). Re-review running. Note: a killed task process now loses the script's output so far.
- SPB-112/140/148 fix round 1 done: a1aee9f, 6a5090f, 306c41c, c63149d (folderKey dev:ino, setup lock, tests use a temp list, NFKC + re-tier suspects, docs). Re-review running. Pruning stays a follow-up (do it in setup under the lock).
- SPB-133/135: branch worktree-agent-af65f7f5c38057ef5, 423d81f (133), b10da3c (135). Review running. READY FOR THE LANE: SPB-135's live
  read-only run (live-run.sh, port 7796) waits for the Studio Pro lane after SPB-150/190. Follow-up: screen-demo-live and phase-exit
  timing tests fail under load (one flaky-tests ticket).
- SPB-112/140/148 review 2: earlier findings fixed; criteria met but CHANGELOG (release). Fix round 2 (last): stale-lock takeover race + release() deleting another's lock, doc line for a lock left by a killed setup, decisions-file suspect pattern refusing honest pricing-tier / Risk Score lines. After it: I re-run the reviewer's probes myself, then merge.
- SPB-120/144: branch worktree-agent-aae660ba230a4edd6, 52ec7ff (120), 56ee814 (144). Review running. READY FOR THE LANE (live proof: throwaway
  open, Titan Time closed normally, install from main after merge, run the task, both PROVEN). Release: CLAUDE.md Titan Time paragraph replacement
  (in the agent's report). studio-box-1 command after pull: powershell -NoProfile -ExecutionPolicy Bypass -File
  "C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\planning\tools\studio-box\install.ps1". Follow-ups: task ExecutionTimeLimit 15 -> 30 min on both
  boxes; retire sp1112-port.mjs after proof; the opener takes no input lock. Behaviour change: Titan Time now also gets the model service (8782).
- SPB-150/190: branch worktree-agent-a2173ce676e3c50f1, 11eb0e1 (150: Close-AfterSignIn fix + docs), 46033bc (190: research note). Review running.
  SPB-150 both criteria met (Commit locally never pushed in 5 rounds; message kept). SPB-190: connected met on 11.12.6; 11.12.2 save/push/pull ok,
  commit refused by machine setup (CE6208 JDK pref, CE9803) -> split into a follow-up; 11.15 and 11.17 not checked (said so).
  Needs Josh: studio-box-2 (josh52) has no saved Studio Pro version-control sign-in: every Studio Pro commit/pull/push stops at the Sign In box.
  Follow-ups: Brookfield "changes"+pushed commit unexplained; Sign In box after a step started (Wait-CommitClosed, pull) times out with wrong reason;
  11.12.2 JDK preference vs Java 21 on box 2 (likely WebCoQuote too); SPB-190 on 11.15/11.17. Left: spb-190-proof(+remote.git), 11.12.6 MCP port setting 7805.
- Lane: SPB-135 live read-only run now; then SPB-120/144 live proof after its review.
- SPB-133/135 review 1: SPB-133 met; SPB-135 AC1-2 met. Sent back (after its live run): whole-read error passed on as a result (false "no test
  mentions it"), silent 11.17 depth cap, JSON pointer escaping, empty path / trailing slash, static depth test blind spots, exit codes in the header.
  Release: correct the 2.34.2 CHANGELOG note that says app-run, find-affected-tests and probe-*.mjs are still refused on 11.12.6.
- SPB-149 review 2: earlier findings fixed, both criteria met. Last fix round: output lost when the task process is killed (buffered log),
  #requires/blocked script exits 0, .cmd scripts refused by the parse check, -TimeoutMin 0, grace-period race, parent-PID reuse.
- SPB-135 live run done on the 11.12.6 throwaway (live-run.txt: every changed script's read succeeded path by path). Fix round 1 done: 5406666,
  0a0774b, 33f964a, 803d861, 9dcf261, d2300ea. Re-review running. Lane free.
  Follow-up: close-app.ps1 refuses the throwaway (no workspace / no autonomous block); the agent closed its own Studio Pro by the lock's pid,
  CloseMainWindow. Needs a planning/tools close-app or an apps.json route.
- MERGED SPB-112/140/148 (adf1c99) after review round 2 and my own re-run of the reviewer's probes (stale-race 0 overlaps x3, race 4 distinct ports, tier/nfkc probes as expected). Full tests on main running. Known limits documented: look-alike letters; markdown-wrapped `cosmetic` refuses (fail closed).
- SPB-120/144 review 1: no path deletes a live lock; SPB-120 AC1-2, SPB-144 AC1-2 met. Sent back: opener ran the checkout's working tree (now: the
  installed plugin release + an installed copy of the opener), task limit 15 min vs launcher worst case (installer sets it), empty/zeroed lock refused,
  EnableMcpServer no longer switched on, "already open" for the wrong app, 8.3/relative path miss, CIM failure at sign-in, relative -Repo.
- CLOSED SPB-149 (done) after my re-check of the reviewer's probes on r3 (orchestrator-recheck-r3.txt). Filed SPB-194 (sb-run's own exit code). Optional, needs Josh: sb-run printing UTF-8 over SSH.
- SPB-150/190 review 1: SPB-150 AC1 met, AC2 met with caveat. Sent back: late window (>8 s) and reopening window reported clean, only Expect covered
  (Finish-Combine, pull loop, Wait-CommitClosed, other steps' windows not), docs claim results only ui-override.ps1 made happen, 11.12.2 save on a
  real unsaved change not shown, UIA timeout escapes. SPB-190 "connected" evidence ran through ui-override.ps1 (cancels the Sign In box): decide at
  close whether to split the rest into a ticket that waits for Josh's one-time Studio Pro sign-in on box 2.
- SPB-150/190 fix round 1 done: 3bc22ee, 3c2506c, 58f1688 (15 s quiet, cap never clean, UIA timeout unsettled, all sign-in sites, docs name ui-override.ps1, 11.12.2 save corrected). Asked for one more: Wait-CommitClosed cancels only the Sign In box, never Studio Pro's own commit windows. Then re-review.
- SPB-150/190: c784cd4 (Wait-CommitClosed cancels only the Sign In box). Re-review running.
- Full tests on main after the first merge (a6f5fe4): 976 tests, 968 pass, 2 fail (screen-demo-live "steps that run too long" and the
  SPB-172 recorder lag); both pass alone (2/2). Load-dependent, as in the baseline.
- SPB-133/135 review 2: findings 1,3,4,7 fixed, 2 fixed (over-count only). Last round: live run again on d2300ea's code, static check
  catches next-line argument objects and .sh, over-count comment. Then merge.
- MERGED SPB-133/135 (7a0d0fb) after review round 2 + final live run (live-run-final.txt on d2300ea's code) and d99b4d7. 65/65 touched tests pass on main. Full run next.
- SPB-150/190 review 2: fixes 1-6 confirmed. Last round: name unlisted windows left open (Rebase complete), only the Sign In box once a step is under way (Finish-Combine, push Expect, sp-commit Stop-OnSignIn), never close a Warning, catch Studio Pro exiting mid close-out. Then I re-run the probes and merge.
- SPB-150/190 last round done: 6c811bf, 52b77a7. My re-run of the reviewer's window probes on the final code (midcommit with -only Sign In: only the box pressed, 4 windows named; late10 closed; late20 = documented limit; timeout and reopen unsettled; rebasedone named). Merge after the running full test finishes.
- SPB-120/144 fix round 1 done: 552473a, 8f6c3b7, a1a96b7 (opener copied into %USERPROFILE% and runs the INSTALLED suite's launcher, tasks set
  to PT1H by the installer, empty/zeroed lock stale unless a Studio Pro names the app, MCP switched on under the launch lock, "already open" needs the
  .mpr on the command line, 8.3/relative match, 7-try process list). Re-review running. Note: the sign-in open gets SPB-120's lock fix only once
  Titan Time's workspace installs the new release.
- MERGED SPB-150/190 (a968449). Full tests on main after the second merge (7a0d0fb): 991 tests, 985 pass, 0 fail, 6 skipped. Third full run running.
- SPB-120/144 review 2: earlier 1-6, 8 fixed, 7 mitigated. Last round: throwaway task fails (no mpr in its settings), node stderr kills the opener
  under Stop (MCP switch), errors don't reach the task log, multi-account version pick, same-file-name "already open", two quoting forms.
  Note for Josh: the reviewer's attempt to run the real opener with -App throwaway was blocked by the auto-mode check; it used a copy instead
  (nothing redone on its behalf). SPB-120's fix reaches the sign-in open only once Titan Time's workspace installs 2.35.0.
- SPB-120/144 last round: 1d6c363, efbfac4. My re-run of the reviewer's opener probes (with launch.mjs added to its stand-in plugins, which the final opener requires): S1-S4b, Q1-Q2, M1 all as wanted (orchestrator-recheck-round3.txt). Merge after the running full test.
- MERGED SPB-120/144 (72b64d7). Full tests after the third merge (20e36fd): 1006 tests, 1000 pass, 0 fail. Opener tests 40/40 on main. Lane -> opener agent for the live proof.
- Filed follow-ups SPB-195..205 (205 Talon laptop forward; 201 Studio Pro sign-in on box 2 needs Josh; 203 split from SPB-190, depends on 201, 202). Release 2.35.0 / starter 2.3.2 prepared on main under the release lock; waiting on SPB-144's live proof.
- SPB-144 live proof, run 1: installed from main (old opener backed up, both tasks PT15M -> PT1H), Titan Time closed normally (no prompt), the
  throwaway opened from the agent session -> ELEVATED, so the Titan Time task (normal level) refused "a Studio Pro whose version can't be read
  (elevated?)" as designed. Restored: throwaway closed, Titan Time reopened by the task (pid 788, PROVEN). Titan Time's repo checked clean.
  Run 2 (throwaway via its own task at normal level) running. Follow-up to file: agent sessions on this box run elevated, so every Studio Pro
  an agent opens blocks normal-level launchers, including the sign-in task.
- SPB-144 live proof run 2 PASSED (live-proof.txt): throwaway by its own task beside Titan Time; Titan Time closed normally and reopened by its task beside the throwaway; both PROVEN together; only the throwaway closed. Titan Time open (pid 3396), repo clean. Release tests running.
- Release tests on main with the 2.35.0 changes: 1026 tests, 1019 pass, 1 fail (SPB-172 recorder lag, passes alone: SPB-198), 6 skipped.
- CLOSED SPB-112, 120, 133, 135, 140, 144, 148, 150, 190 after release 2.35.0 / starter 2.3.2 (55dfbec; main, release and both tags at 55dfbec). No open ticket invalidated. Changelog review running.
- Release-notes review (fresh agent): 10 corrections + missing lines; applied to CHANGELOGs and CLAUDE.md on main. Two suite-doc errors ticketed as SPB-207 (next release).

## Wave 2 (2026-12-17, evening)
Josh: "choose a batch of tickets that are not features … up to 15 that you can do now". Picked: SPB-206, 207, 194, 195, 196, 198, 199
(bugs) and 143, 131, 139, 129, 122, 128, 147, 113 (chores/tasks). Left out: stories, tickets waiting on Josh (201, 202, 203, 197 needs
delete OK, 200 needs sign-in), studio-box-1 work (204; SSH refused), larger Studio Pro investigations (075, 116, 118, 121, 136, 205).
First-wave answers carry over (SSH to laptop; Titan Time closed only normally if nothing unsaved; one release at end; move release).
Triage agent running.
Triage done (HEAD ac52aeb). Groups (no shared files between running agents):
- A (worktree): 195, 196, 207, 113 — setup.mjs/setup-ids.mjs, autonomous + gate-5 docs, unit-gate comment/test, gate-result MENDIX_MX, run.md.
- B (worktree): 198 — timing tests (screen-demo-live, phase-exit). 122's phase-exit item left to B.
- C (worktree, Studio Pro lane 11.12.6): 206, 199, 122, 147 — launch-core refusal, planning open-app/close-app, apps.json, token-name rule.
- D (worktree, no Studio Pro): 128 — restructure.mjs paced/themesource/held folders; live proof needs the lane after C.
- F (worktree): 143, 139, 129, 131 — research-notes, starter manual-steps + open-studio-pro SKILL, tested-limits, README release steps.
- H (laptop over ssh, no repo code): 194 — sb-run exit codes.
Launched 6 agents (all background): A setup/docs/mx (195,196,207,113), B timing tests (198 + 122's phase-exit item), C launch/close
(206,199,122,147; the only Studio Pro lane; Titan Time closed only normally if needed for 206, reopened by its task), D restructure (128, no
Studio Pro; live run scheduled after C if needed), F docs (143,139,129,131), H laptop sb-run (194, over ssh, no repo commit).
- F (docs) reported: 5748963 SPB-139, 84f4cdc SPB-143, 59d7410 SPB-129, dfd1772 SPB-131. Reviewer running. Follow-ups: reword revive notClosed message; planning/tools tests leave a ModuleAnalysisCache folder.
- F review: no bugs; 4 overclaim fixes sent back (Save unproven, save prompt not always the cause, documentContent error/minimum unproven, test regex passes negation). Version bump finding = release (mine).
- H (laptop SPB-194) reported: sb-run new SHA 5897176C…, backup .2026-12-18-spb194.bak, codes: own/1/-1/124 timeout/125 no exit file; no callers found. Reviewer running.
- MERGED F (docs) after review fix round 1: e808a3f. Tests 37/37 on the branch.
- H review: no blockers; sent back (1) low byte 0 -> exit 1, (2) caller search cut short by Win32Exception. -Command gives 1 is documented. Board: SPB-194's blank AC3 to fill at close.
- A reported: ec7651e 195, bc90bad 196, 3a52499 207, 0e420fe 113. Full suite 958/969 with 4 fails (phase-exit, stale-lock, side-by-side, screen-demo-live) passing alone. Follow-up: commit.mjs ignores MENDIX_MX (commit.mjs:38). Reviewer running.
- D reported: ca093b0 SPB-128 (themesourceDir refusal, holds age out at 30 days, probe-themesource cleanup, paced in prove/repro). Live run needed on throwaway after C frees the lane: prove-restructure.mjs throwaway; repro-module-hang.mjs throwaway --modes plain,burst --rounds 1. Reviewer running.
- A review: findings sent back (MENDIX_MX only in gate-result; stale reviewLink; prune re-check; lock freshness under slow hosts; behaviour test; unsourced 6-23 s). Board: blank AC boxes on 195/196/207 to fill at close; changelog at release.
- C reported: 25aeb56 147, 528c616 206 (de-elevated start via one-off task), 6a23046 122, 46c418c 199 (planning close-app.ps1). Titan Time untouched. Follow-ups: laptop stale checkout 1cc2f1c + old suite caches read spb-box tokens; run real TT task beside agent-opened SP; revive.mjs wording. Reviewer running (no Studio Pro). Lane -> D for SPB-128 live run.
- D review: stray ModuleAnalysisCache binary committed (remove, .gitignore /Microsoft/); sweep robustness (null plan, broken junction); CLI undo outcome; undo/age-out race; --gap header; evidence count. Sent back after its live run.
- C review: SPB-206 SECURITY — token in the PowerShell event log (readable by interactive users) via -EncodedCommand; late start after timeout; no-session case fails instead of falling back. Plus cwd/env, NUL .a, pid reuse in close-app, ~ in uniqueness test, test task count, evidence note. Sent back; no Studio Pro lane until D frees it. Not merged.
- A fix round 1: 9c8ee70 195 (old-port reviewLink removed), a336c2d 196 (re-check, lock refresh), e4b5bc5 207 (behaviour test), 357e629 113 (lib/mx-path.mjs, all mx runners incl run-app.ps1). Suite 968/974, 0 fail. Re-review of the fix commits running.
- C fix round 1: 61a7d7b 206 (task runs studiopro.exe directly; no token in any log, probe D; timeout -> late start reported, no-start falls back; no session -> fallback), 1c76733 122, 6f22870 199, e43475d 147. Old 00:26 token: log wrapped, process closed, token file rewritten. Re-review running (no Studio Pro). Lane queue: D (running) -> C live re-proof (throwaway only).
- C re-review: token absent from all logs (confirmed). HIGH: query.exe stderr under EAP Stop throws -> no-session launch crashes instead of falling back. Plus stale tasks after a killed launcher, late-start matching, % expansion. Sent back as the last round (round 2); I re-run probes myself after.
- CLOSED SPB-194 (laptop sb-run E4EF5A96…; orchestrator re-check: exit 256 -> ssh 1). A re-review: no blockers; last round sent (.cmd via PATHEXT, merge mx precheck, EPERM on lock create, wording, scheme-less link, config.ps1 header).
- C fix round 2: 97d4180 206, 803ddb8 199. Orchestrator re-ran the reviewer's probe2 against it: nouser -> False, warns, falls back (the probe's own fake SystemRoot breaks the fallback Start-Process, a probe artifact), no task left; fail -> null; disc/german -> True; other user at the console -> null (query.exe exits 1), so it tries the task and falls back after 30 s — known limit, noted for the changelog. No 3rd round. C waits for the lane (D holds it).
- A fix round 2: ff2bcc3 195, c5f7910 196, f28fa07 207, 03d893d 113. Orchestrator probe: mx shim on PATH / full .cmd refused with a clear line, quoted full path used, blank -> install folder, relative refused; changed tests 43/43. MERGED A into main (43670bf). Full tests on main running.
- D live run PASSED (prove-restructure ALL PASS, holdLeft false; repro gap15 and gap0 no stall, only its own zz042_m/n removed; throwaway closed normally; TT open). Fix round 1: 1d02068. Re-review running. LANE -> C for the SPB-206 live re-proof.
- D re-review (1d02068): nothing blocking. Last round sent (doc exceptions, temp-hold busy check, known-limit wording, repro header, 2 tests, evidence note on which code the live run used). Will SQUASH-merge D so the stray ModuleAnalysisCache blob never enters main's history.
- MERGED D squashed (bf18522); restructure tests 71/71.
- Full tests on main after A (43670bf): 1040 tests, 1030 pass, 2 fail + 2 cancelled, all in screen-demo-live (the SPB-198 flakes), run while C's live re-proof and agents were going. Rerun alone after C frees the lane / after B merges.
- C live re-proof PASSED (normal level Medium, real token 0 hits in 6 logs + Tasks folder, closed with close-app, TT untouched). MERGED C (dc07f75).
- B reported: 23fae24 SPB-198 (tests only: phase-exit clocks from the stand-in's own start; too-long limit doubles; 10-min hang guard; cross-run lock + up to 3 recordings for the lag test). Follow-ups: stale-lock live-lock test under concurrency; setup-ids six waiters (likely fixed by A's EPERM retry — B's base predates it); helpers 1.5 s timeout; product: title-card drift; lock takeover race. Reviewer running.
- B review: bounds too loose (25 s slow stop and 20 s graces now pass; old tests caught them), lock wait unbounded, double takeover, pair-1 evidence invalid, retry trade unstated. Sent back (round 1).
- RELEASE 2.36.0 / starter 2.3.3 started now (lock taken), without B: B is tests-only, no project-visible change, merges after and ships next release.
- Release tests 2.36.0: 1076 tests, 1069 pass, 1 fail (SPB-172 recorder lag; passes alone), 6 skipped.
- RELEASED 2.36.0 / starter 2.3.3 (d55fc27; main, release, both tags). CLOSED SPB-113, 122, 128, 129, 131, 139, 143, 147, 195, 196, 199, 206, 207 (finish: nothing unblocked or invalidated). Filed SPB-208..213. Changelog review running. Left: SPB-198 (tests-only, next release).
- 2.36.0 release-notes review (fresh): 11 corrections + 5 missing; notes rewritten on main (device-name refusal narrowed, token exposure stated incl. normal-level command line and audit policies, live-proof scope, 8 s late-start window, hard stop, cwd, MENDIX_MX scope, merge precheck scope, hold exceptions, 2.35.0 corrections pointer, starter 2.3.2 rewording). Filed SPB-214 (setup keeps a device-name app id), SPB-215 (SKILL.md 'never blocks', Test-UserSignedIn comment).
- Worktrees removed: F, A, C, D (D's branch = squash commit bf18522 exactly, so its stray-cache commits are gone with it). B still running.
- MERGED B (cf36252) after one review round + orchestrator re-run of the grace breaks (both fail, real 14/14). CLOSED SPB-198. Wave 2 complete: 15/15 closed (14 released in 2.36.0 or plan-only; SPB-198 tests-only, ships next release). Follow-ups SPB-208..215.

## Wave 3 (2026-12-18): every non-feature ticket doable now

Josh: "yes go ahead, and yes change the Java setting" (SPB-202 may point 11.12.2's JDK at Java 21; SPB-208 by the
patch-file route; SPB-197 by new ports, nothing deleted). Earlier answers carry over. Laptop SSH alias: `codingjosh`.

| Agent | Tickets | Where | Lane |
|---|---|---|---|
| A | 209, 213 | worktree | none |
| B | 210, 211 | worktree | none |
| C | 212, 214, 215 | worktree | none |
| E | 116 | worktree | none |
| F | 118 | worktree | 11.17 on spb-072-proof (7800) |
| G | 136 | worktree | 11.12.6 throwaway (7796) |
| H | 121, 197 (box 2), 202 | box 2, no repo code | 11.12.2 (spb-190-proof) |
| I | 205, 208, 197 (laptop), 117 if WQ >= 2.27 | laptop over SSH | none |

Held: 201 (Josh signs in), 203 (needs 201/202), 204 (box 1 install.ps1 first), 200 (waits on a sighting / Team Server),
075 (waits on next 11.12 sweep timeout), 117 if WebCoQuote < 2.27. Release at the end: suite 2.37.0 (starter only if
its files change).

### Wave 3 progress
- H done: 121, 202 in-review (no code); 197 box-2 part; apps.json ameristar-1115-proof port 7793; research note added. Filed 216-218.
- I done: 205, 208, 117, 197 laptop part, all in-review; CLAUDE.md forward ports updated. Filed 219-221. Needs Josh: restart Workflow on laptop (18812/28812 live).
- E (116) reviewed, fixed, merged 8e5ac16. Changelog fragment: layout kept (BOM, CRLF/LF/CR, indent, ending); matchers anchored; known limits = other CLAUDE_CONFIG_DIR + pre-rename gap (README section). CHANGELOG 2.27.0 line 514-515 superseded — say so.
- PAUSED (Josh, 2026-12-18): A, B, C, F, G asked to stop at a clean point, commit (WIP: for unfinished), close their Studio Pros. To resume: check each worktree's branch/state, resume the same agent with SendMessage, then review -> merge -> release 2.37.0 (fragments above + theirs) -> close 116, 121, 202, 205, 208, 197, 117 and the rest with finish.
- F (118) paused clean: all 4 criteria done, commit 10e08a3 on worktree-agent-a4299347da90ae66b (not reviewed yet). Assert-Front asks Windows (GetWindowThreadProcessId) instead of Read-Uia: note at close. Full suite 998/1006, 2 fails = restructure-modules ageOutHolds (also in its baseline; confirm on main). 11.17 Studio Pro closed. Fragment: bounded UIA helpers in uia.ps1; named timeouts; front check asks Windows. To file: UIA3 TransactionTimeout spike; control-pattern .Current reads; open-app.ps1 lock-file timeout on ameristar-1117.
- G (136) paused clean: both criteria done, commit d340e25 on worktree-agent-a766d60ff13c4a16c (not reviewed yet). ds-smoke on 11.12.6 falls back to model service, then checkout (lib/project-security.mjs); live FLAG on throwaway both routes. Throwaway closed. Fragment + research-notes text in its report (model service ~1 s live; disk <1 s last save; mx dump-mpr ~30 s; export-security-overview refuses below Production). To file: restructure-modules ageOutHolds 2 fails (seen by F and G); parallel full runs queue on mx-screen-demo-live.lock.
- C (212, 214, 215) paused clean: all coded and committed (a548fac, b436697, 423d535 on worktree-agent-a8b9b02f7638898ff; not reviewed yet). 214 REFUSES a kept device-name app id (not warn). Full-suite run still owed. Starter changes too (manual-steps.md + SPB-139 test) -> starter release 2.3.4 needed. Fragments in its report (incl. correction to 2.36.0 notes). Possible flakes: Get-StartedSince (unelevated-start) under load; auto-push SAG-087 lock test; ageOutHolds x2.
- B (210, 211) paused clean: fe16843 (210), ebfd6f1 (211) on worktree-agent-a9939f2e736520282 (not reviewed). Left: concurrent full-run pair on ebfd6f1 (proves 210 AC1, 211 AC2) and one under-load recording with committed tol-4 code + frame grabs (211 AC1); commands in its report / SPB-211-evidence\carddiag.mjs. Videos never longer. ageOutHolds x2 failed in all its runs too.
- A (209, 213) paused clean: 63841c1 (209), c06991e (213) on worktree-agent-ae3cda40cebddfe7e (not reviewed). 213 proven. 209 still owes two concurrent full-run pairs. To file: restructure-modules ageOutHolds x2 fail every time, even alone (fixed time 2026-12-18T12:00Z — likely date-dependent, broke today); concurrent flakes uia-find 'Find-Uia's wait…', Get-StartedSince, screen-demo-live 'a recorded tutorial…'. Old C:\foo\AppData left from 2026-12-17 (Josh may delete).
- ALL PAUSED. On resume: (1) file ageOutHolds bug + flake tickets; (2) owed proofs: concurrent pairs for 209/210/211 (one shared pair can serve all three branches only if merged first — run on main after merging A+B), 211 under-load recording; full suites for C; (3) no-context reviews for A, B, C, F, G; (4) merge, release 2.37.0 + starter 2.3.4, notes review, close.
- RESUMED then PAUSED AGAIN (Josh, 2026-12-18). Since resume: closed 117, 121, 197, 202, 205, 208; SPB-222 (ageOutHolds test clock) fixed on main 11540b0, in-review; SPB-223 filed (concurrent flakes). Merged A (209, 213) as 4bc1308; 213 in-review; 209 owes the concurrent pairs (run on main once B merges). C fixing review findings (research-notes quote, non-string app crash, "nothing changed" wording). G fixing 6 review findings (false OK on mismatched app, fallback reason, bare flags, reply text in errors, corrupt unit naming, r.text). Reviews of F (118) and B (210/211) asked to report what they have. On resume: read those reports, send findings back, merge, run concurrent pairs on main, release 2.37.0 + starter 2.3.4.
- C paused again: all 3 review findings fixed (7395194 merge main, feab2c2 research-notes quote + test, e85c99b non-string app refused, 'nothing in the workspace was changed'). Changed files 57/57. Full suites (agentic, starter) still owed. Ready to merge after suites.
- G paused again: all 6 review findings fixed in 1e9bd52 (after 876a969 merge of main): WRONG APP exit 2; unheld role = FLAG; UNKNOWN -> CHECK; fallback reason + 10 s per GET; bare options = USAGE; no reply text in errors; bad unit names file. mf-build 24/24. Full suite owed. Note: change in behaviour on 11.15 too (unheld role FLAG) — mention in changelog.
- F (118) review, partial (paused): 107/107 changed tests pass; criteria 1, 2, 4 met; 3 met but pin weak. To send to agent F on resume:
  1. (Med) uia-find.test.mjs:95 pin is case-sensitive; `.findall(`, `.FINDFIRST(`, `.FindAll.Invoke(`, `.'FindAll'(` bypass it; add the i flag and those forms. The allow-list at 82-85 matches exact line text, so a duplicate copy is allowed too.
  2. (Low-med) nested Find-Uia inside filters (private-value.ps1:120,190,198; sp-merge.ps1:608,631; probe-background.ps1:276): an inner timeout makes the outer search retry, about 6 timeouts or roughly 7.5 min worst case, and the error names the wrong search.
  3. (Low) Read-Uia throws on a $null element where the old code gave $null; audit the call sites.
  4. (Low) click helpers' FromPoint, GetParent and GetRuntimeId, and Invoke-Menu's ExpandCollapseState, are still unbounded.
  The reviewer didn't run the blocked-window probe or the live Get-Message/sign-in-box checks.
- B (210/211) review, partial (paused). To send to agent B on resume:
  1. (Med, project rule "videos never longer") demo-lib.mjs:618-620: startAt = cardAt (browser time) but the hold sleep starts after p.evaluate returns, so a carded video is L longer (L = evaluate return delay). Fix: sleep Math.max(0, seconds*1000 - 450 - (Date.now() - drawn)); correct the comment.
  2. (Low) capture.mjs cardLagIn ~147-161: card already showing at window start returns ~1.5 instead of null; return null when first === from and frame from-1 is card-coloured.
  3. (Low) lag-cut test bound |lag| < 1.5 is nearly empty; tighten, and make "first recording" visible (no "recording 1 of 3 failed").
  4. (Note) isCardColour heuristic could latch on a dark-blue page.
  Live lag-cut and line-up tests not run by the reviewer. The reviewer removed a stale mx-screen-demo-live.lock (dead pid 16504). It may have left Chromium processes from its stopped run; it couldn't tell which were its own.
- Main 9c83a25 (after C+G merge): agentic 1003/1010 (1 fail = unelevated-start 1 s window under load, passes alone 11/11; 6 skipped), starter 16/16. Evidence planning/reviews/wave3-evidence/.
- Resumed 2026-12-18 (second time): C (39a5ee9) and G (9c83a25) merged after their review fixes, with the reviewers' probes re-run by me. Main 9c83a25: agentic 1003/1010 (1 load flake, passes alone), starter 16/16. F merged b225a4f (SPB-224, 225, 226 filed). B merged 195a3d5, then its final review round 60bad03 merged as 21e6265.
- Concurrent pair 1 on 195a3d5: a and b each 1015/1021, 0 fail, 6 skipped; lag-cut passed on recording 1 of 3 in both; stale-lock and helpers passed. Pair 2 on 21e6265 (final) is running, then the starter suite. Then: release 2.37.0 + starter 2.3.4 (drafts in scratchpad changelog-2.37.0.md, changelog-2.3.4.md), notes review, close 116, 118, 136, 209-215, 222.
- RELEASED 2026-12-18: mendix-agentic 2.37.0 + mendix-starter 2.3.4 at bf656f4 (main, release, both tags; ls-remote checked). Release-tree suites: agentic 1016/1022 0 fail 6 skipped, starter 16/16, planning 59/59 (wave3-evidence/release-2.37.0-*.txt). Pair 2 on 21e6265: a 1015/1022 (1 fail, SPB-223 unelevated-start), b 1016/1022 0 fail. Closed 118, 136, 209, 210, 211, 212, 213, 215, 222. Left: notes review (running), then close 116 and 214.
- Notes review (no context): starter accurate; 2.37.0 needed fixes (sign-in check not a named timeout; ds-smoke CHECK/exit 1/USAGE/WRONG APP missing from must-do; FLAG scope; SPB-198 uncredited; 2.28.0 line; screen-demo card claims; outward-wording matcher). All fixed on main. Closed 116, 214. Wave 3 release done.

## Wave 4 (2026-12-18): the remaining non-feature tickets

Josh approved: 11.15 and 11.17 JDK settings changed on both boxes (backup first); studio-box-1 worked by way of the laptop
(`ssh codingjosh` then `ssh studio-box-1`, checked working), including install.ps1 there; a decision page for SPB-220.
Base: main 8edd9a5 (2.37.0 / 2.3.4 released).

| Agent | Tickets | Where | Studio Pro |
| --- | --- | --- | --- |
| uia | SPB-224, SPB-225 | worktree | none (WPF test window) |
| timing | SPB-223 | worktree | none |
| sp-lane | SPB-226, then SPB-216 | worktree + box 2, box 1 Settings.sqlite | only lane: 11.17 proof copy, then 11.15 check |
| doctor | SPB-217, SPB-218, SPB-221 | worktree, laptop over SSH | none |
| box1 | SPB-219, SPB-204 | box 1 via laptop, box 2 | none |
| orchestrator | SPB-220 | decision page, then laptop | none |

Left out: SPB-201, 203 (need Josh's sign-in); SPB-075, 200 (wait on a real event); stories 034, 115, 125, 132, 191-193.

### Log
- 5 agents launched (uia, timing, sp-lane, doctor, box1). SPB-220 decision page: http://studio-box-2:8765/spb-220-laptop-tidy.html (sizes measured on the laptop, nothing changed); waiting on Josh's answers.
- sp-lane reported. SPB-226: lock was late not missing (6 min 08 s on that 11.17 start vs fixed 5 min); open-app.ps1 -LockWaitMinutes default 10, lock-wait.ps1, commit 29b26af on worktree-agent-a53c657e635b7c601; fresh review running. Filed SPB-227 (suite launcher launch-core.ps1 has the same fixed 5-min wait).
  SPB-216: box 2 11.15 + 11.17 JDK paths fixed (backup Settings.sqlite.2026-12-18T19-16-34-865Z.before-spb-216.bak); spb-072-proof in 11.17: no CE6208/CE9803, one error left CE7159 (private constants without values; SPB-125 territory). Box 1 already correct, unchanged. Proof copy has 51 staged vendorlib jar updates (2.60.4 -> 2.61.3) left uncommitted. Agent's Studio Pro 18676 closed normally.
- uia reported: SPB-224 IsHungAppWindow check before/after the look (445a309), SPB-225 UIA3 costed, not adopted (0c97ed0), branch worktree-agent-a697bfe66e79309a8; fresh review running. Filed a Find-Uia hung-check follow-up.
- SPB-226 review 1: AC2 met. Sent back (round 1): sign-in click deadline still 9 min (derive from lock wait), early exit when Studio Pro dies, cap huge -LockWaitMinutes, run the timeout branch in a test, one default. Mine: tick/fill blank criterion, write Notes at close.
- SPB-224/225 review 1: all criteria met, no correctness bugs. Sent back: exit-during-look reads absent (add HasExited in after check), doc gap wording. Left as known limits: pid with no windows -> absent (pre-existing), any visible hung window -> failed. Mine at close: Notes pointers, blank boxes. SPB-228 is the Find-Uia hung-check follow-up.
- SPB-224/225 fix round d209f05 (exit during look -> failed; doc gap), S6 probe now failed both times. Merged into main (3f816fc). Changelog fragment: sign-in look failed for not-responding/exited Studio Pro; UIA3 costed, not adopted.
- doctor reported: SPB-217 hosts list per apps.json entry (baa00c2), SPB-218 doctor shows empty stray folders as info (b0f8cf6; cause: empty .claude/agent-memory/mendix-agentic-model-reviewer made by Claude Code), branch worktree-agent-a8f99691d66109dab; fresh review running. SPB-221: Hubspot POC's starter stopped at step 1, no app ever created; warning is right -> Josh: resume or retire. Filed doctor 'app not created yet' story.
- sp-lane fix round: e902451 (SPB-226 review items) and 1fbc290 (SPB-227 launch.lockWaitMinutes, default 10, 1-15; revive/open-on-start limits 30->40 min; starter docs change -> starter patch). Fresh review of 8edd9a5..1fbc290 running.
- SPB-217/218 review 1: SPB-217 met. Sent back: empty-folder info hides the reviewer-memory-in-checkout risk (name risk+remedy, find origin), git-only rule, deep-tree RangeError, open-app machine label, README keepInCheckout row.
- SPB-226/227 review 2: AC2 met; budgets fit. Sent back (round 2): cap open-app -LockWaitMinutes at 15 (port guard), launch-lock 600 s wait vs 19 min hold, document >30 s handover gap as known limit, text/null values. Mine: SPB-226 Notes + blank box, write SPB-227 criteria.
- box1 reported: box 1 pulled to 8edd9a5, install.ps1 run (old opener backed up), spb-box tokens deleted (3), ports: spb-1115-proof 7793/8793/8815, spb-072-proof 8816, Talon 8812 (working tree only), 2.37.0 doctor no review-port warning; no caches deleted; sp1112-port.mjs deleted both boxes, nothing refers. Sign-in run of new opener still to come on both boxes. Filed Talon box-1 workspace behind + stale worktrees tickets.
- Closed SPB-219, SPB-204 (finish.js: discovered = SPB-230, 231 filed; nothing invalidated/deferred; no decisions).
- SPB-226/227 round 2 (0bf60b4, 9937bd4): opener cap 15, second launch waits 30 min (hold ~26), handover limit documented, text/null. Merged into main 932852d. Closed SPB-216 (no diff; CE7159 left on the proof copy, SPB-125's subject).
- SPB-221: Josh retired Hubspot POC. RETIRED.md commit 4c7f032 pushed (via box 2 bundle); workspace moved to Documents\Titan\_archive\2026\Hubspot POC with move.ps1. GitHub repo not archived (ask). Closed.
- hubspot-poc GitHub repo archived (Josh asked).
- SPB-220: Josh chose Delete for all eight; done on the laptop (evidence SPB-220-evidence/deleted.txt), Hubspot POC's plugin records removed too. Closed.
- timing reported: SPB-223 d4c82f2 (uia-find load allowance, unelevated-start unique tag + exit code, tutorial one retry on uncaptioned stretch only, lock wait documented in README). Pair: 4 targets pass in both; 2 other flakes filed. Fresh review running.
- doctor fix round 1: 07b6343 (open-app machine labels), 2e2d8a0 (doctor names the risk, git-only rule, iterative walk, docs; guard-reviewers refuses reviewer memory writes from a checkout session unless keepInCheckout lists .claude). Cause.txt: likely a cd into main\. Fresh review 2 running. Filed session-start checkout story.
- SPB-223 review 1: uia-find/unelevated-start still fail on real faults. Sent back: tutorial 20-min limit vs 11-min stale lock (refresh on a timer, own lock only), unreadable cmd.exe still counts as late (unique exe in the test), README wording, clear fx before retry.
- SPB-217/218 review 2: tests pass, criteria met in substance. Final round (cap): guard walks up to the .mpr folder (subfolder sessions), model-reviewer.md + README exception; stray checkout settings and realpath/nested cases documented as known limits. Mine: Notes and boxes at close.
- SPB-217/218 round 3 (3e1cd68): guard walks up to the .mpr folder; doc exception; known limits in the header. Merged into main (open-app.test.mjs conflict: kept both sides; planning tests 66/66). Filed SPB-234 (lisp list-documents read?).
- RELEASED mendix-agentic 2.38.0 / starter 2.3.5 at a0d22ec (main, release, both tags; ls-remote checked). Suites on the release tree: agentic 1028/1034 0 fail 6 skipped, starter 16/16, planning 66/66 (wave4-evidence/). Closed SPB-217, 218, 223, 224, 225, 226, 227. Notes review running.
- 2.38.0 notes review (no context): numbers and settings accurate. Fixed on main: scripts.md said a second launch waits 10 min (now 30) and the note admits it; session-start 5-min ping added as a known limit (SPB-235 filed); 52-min hands-off+model-service worst case; missing keepInCheckout limit; Get-StartedSince test wording; starter 'at worst about 46, 50 with the model service'.

## Wave 5 (2026-12-18)

Approved by Josh: "yes go ahead with all of it" (agents A-D, SPB-230 branch-then-update on box 1, SPB-231 prune merged worktrees on box 1).

| Agent | Tickets | Lane |
|---|---|---|
| A | SPB-235, 233, 232 | worktree; no Studio Pro |
| B | SPB-228 | worktree; no Studio Pro (blocked-window fixture) |
| C | SPB-229, 234 | worktree; the only Studio Pro lane: ameristar-1117 (11.17.0, 7800) on box 2 |
| D | SPB-132 | worktree; starter + approvals; no Studio Pro |
| me | SPB-230, 231 | studio-box-1 via the laptop |

Release planned: mendix-agentic 2.39.0, mendix-starter 2.3.6.
Titan Time (pid 3396) is not touched.

### Log
- SPB-230 done: box 1 Talon changes on local branch box1-uncommitted-2026-12-18 (e238ef8), main ff to 2f990f5 via bundle from box 2.
- SPB-231 done: box 1's 11 merged clean worktrees removed. Box 2's 22 merged clean ones: prune after wave-5 agents finish (the 4 locked ones are theirs).
- C (SPB-229 4faaf4c, SPB-234 c30a1d9): review met/met; 3 findings (starter resume wording, misleading guard hints, whitespace mpr) sent back for fix round 1.
- B (SPB-228 a013a8f): in review.
- D (SPB-132 7cd9649): review found begin then start reopens the approval in a clone (high), no age cap on the older-record fallback, no resume path on another machine, begin overwrites other markers, doc and test gaps; sent back for fix round 1. Release items are mine: starter dependency on the new suite version; CHANGELOG must say what an old starter with the new suite must do.
- B (SPB-228): review found a regression: every polling loop (Wait-Dialog, sp-commit after press, sp-merge...) fails at once on a hung window where it used to wait. Sent back: wait while hung up to a bound, re-search after; plus sign-in-box test race, hung flag, tested-limits.
- C merged to main (051779d) after 2 fix rounds (round 2: comment reason first, ledger required for 'app not created yet', string heads).
- A (SPB-235 d99be03, 233 084701f, 232 053d465): review 235 met, 232 met, 233 partly (false warning under a stray parent .mpr; "." edge cases; unknown whether the hook loads in W\main). Sent back round 1 with the ping-cost, stand-in cleanup and timeout items. Filed SPB-236 (line-up test under sustained load).
- B (SPB-228 7ae4f70): fix round 1 done (wait while hung, up to 150 s); second review running.
- B (SPB-228): second review: met with reservations. A busy window over 150 s fails sooner than base (sp-merge loops up to 300 s); the hung wait ignores -tries; nested searches get fresh budgets. Final round 3 sent: raise the bound to the longest caller loop, nested calls share the deadline, docs true, known limits, a live idle check on ameristar-1117. After this round I check the probes myself (round cap) and merge.
- D (SPB-132 8741c34): fix round 1 done (begin only in a fresh repo of 24 h or less; begin --josh for Josh; 3-day legacy grace); second review running. Filed SPB-237 (raw stack trace with no autonomous block).
- D (SPB-132): second review: AC1 met with holes (shallow clone, orphan branch, amended root, GIT_* env; marker never expires; CLAUDECODE='' bypass), AC2 met, AC3 release mine (starter dep ^2.39.0; CHANGELOG must say update starter together). Final round 3 sent. After it I rerun the probe myself (round cap).
- B merged (c00556ab) after round 3 (300 s wait, one-try callers bounded at 75 s, nested searches share the deadline, live idle 11.17 check: 0 hung). I re-checked the round-3 probe outputs (round cap).
- A: second review: 235 met, 232 met, 233 met with a caveat (the guard now refuses less than base: a second git checkout, a checkout with its own {} settings, svn subfolders). Final round 3 sent: guard = base OR new rule; warn where the folder or its git top holds an .mpr; wait-for-app argument checks; 20 s wording.
- D merged (71937c03) after round 3 (begin at step 5.4 keyed by workspace, strict freshness, 30-day mark, --josh guard). I re-checked round3-probe.txt (round cap): everything the reviewers flagged is refused; the residual 'ended, state deleted, no commits' is documented.
- E launched: SPB-237 (raw stack trace with no autonomous block), worktree from main 71937c03. SPB-236 waits for A (shared screen-demo-live test).
- Box 2 pruned: 27 merged clean worktrees removed (2 in use kept). A merged (6464d4d0; conflict in guard-reviewers.mjs imports, kept both). F launched: SPB-236.
- E merged (f4dd70e3) after 1 small round (junction paths, require-approval test).

- 2026-12-18: F reported SPB-236 (c1e357ff on worktree-agent-a8cc8fb5d96d43a75): test waits for other runs; root cause is Playwright recorder frame ordering. Fresh review launched. Filed SPB-238 (input-lock fixed temp file), SPB-239 (side-by-side EPERM cleanup), SPB-240 (spike: recorder drift in real demos). Agents G (238/239) and H (240) launched in worktrees for this release.
- SPB-236 merged (52a584e4 via merge). Round 2 cap reached; re-checked: present+docs 22/22, helper read. Changelog line added.
- SPB-238/239 (agent G, branch worktree-agent-a50297b19937a1af9, 4450af03 + 27ef1638): review 1 says SPB-238 met and SPB-239 met only for the named test. Findings sent back as round 1: the transaction test kills the child then rmSync's at once (EPERM 30/30 in a probe); the other plain rmSync calls; children left running on failure; input-lock's silent catch; and a curly-quote nit. Note: spb-238-evidence (lowercase) also holds an old real-before/.claude/settings.local.json from 3ab4cab6 (mendix MCP only).
- SPB-240 (agent H, branch worktree-agent-aadf0dba238b69a38, 0c6a5fe4): review 1 found no change to the video, cut, length or step timing. Sent back as round 1:
  - the start lag can be the 0.14 guess and is still compared;
  - raise the limit 0.05 to 0.1, which drops the follow-up ticket;
  - the advice ignores the project screenDemo.capture setting;
  - the warning wording and precision;
  - stale lastEndLag;
  - no timeout on the end-card evaluate.
- SPB-240 round 1 fixed in cf06482c. Review 2 found the video untouched, with three medium findings and two low. Sent as round 2, the last one:
  - the seek decode reads 0.01-0.03 s early when s0 isn't on a frame (medium);
  - the 0.1 evidence comes from first-commit code, so a re-record was asked for (medium);
  - fade versus settled timing bias of about +0.05 (medium);
  - advice when both the option and the project say playwright (low);
  - end window before:1.0 (low).
  After round 2 I re-check the probes myself and merge.

- 2026-12-18: SPB-240 review round 2 fixed (6608bc3f); re-ran the unit file myself (20/20) and checked the whole-second window read and the 7.51/7.53/7.59 test. Merged as 8de19aef (test-file conflict with SPB-236 resolved by keeping both). Changelog line added.
- 2026-12-18: close-out notes drafted for SPB-228/229/234/132/232/233/235/237/236/240 (validate OK). SPB-132 "CHANGELOG" criterion ticks at the 2.39.0 release. Candidate follow-ups not filed: load-proof re-runs (SPB-236) and busy-Studio-Pro proof (SPB-228) are testing-only (Josh cancelled that category); SPB-233 warning gap, SPB-132 re-begin gap and SPB-228 300 s give-up are documented known limits; replacing the Playwright fallback (SPB-240) would be a feature.
- 2026-12-18: SPB-238/239/241 round-2 fixes (96065f7b) re-checked and merged (1775bf7d). Suites on merged main: 1071/0 (6 skipped), 17/0, 66/0. Released mendix-agentic 2.39.0 + starter 2.3.6 at 2c24e59c (main, release, both tags match). Closed SPB-132, 238, 239, 241 (all wave-5 tickets now done). Notes review running. SPB-201: Josh signed in on box 2 (throwaway opened for it); throwaway opened on box 1 for the same (box 1 opener tasks fail: old suite 2.22.0 for throwaway, Enter-VersionLaunch missing; Titan Time on box 1 shut down normally at 21:58:32, cause unknown).
- 2026-12-18: notes review found 9 misstatements + 7 omissions (wrong begin path, SPB-233 guard claim, SPB-228 bounds, etc.); corrected on main as 0f2cef5a. Wave 5 complete: open tickets are only features (034, 115, 125, 191-193), Josh-only (201, 203) and event-waiting (075, 200). Backlog opened.
- 2026-12-18: SPB-201 closed (box 1 Titan Time pull after sign-in: FETCH_HEAD 22:39:20, no 401). Josh: "run 203" — agent started on SPB-203 (connected commit/pull/push/save on 11.12.2, 11.15, 11.17 proof copies on box 2, no override).

## Wave 6 (2026-12-18)
- SPB-203 run 1: 11.15.0 all passed; 11.12.2 save passed, VC ops met the Sign In box; 11.17.0 VC ops met it. Cause: sign-in kept per Studio Pro version (SPB-201 was 11.12.6). Needs Josh to sign in on 11.12.2 and 11.17.0, then rerun those two.
- Filed SPB-242 (nested Sign In box missed: ui.ps1 Get-Dialogs) and SPB-243 (steps reported failed that landed after the cancel). One worktree agent on both.
- 2026-12-19: SPB-203 run 2 passed on 11.12.2 and 11.17 after Josh signed in in each (no Sign In box); closed. Save of a truly unsaved change shown on 11.12.2 only (11.15/11.17 writes save themselves).
- 2026-12-19: SPB-242 (0f6ac091) and SPB-243 (787c1477) done on worktree-agent-a852af4cab8ef9b35; full suite 1092/1086/0 fail. Fresh review round 1 running. Fragments: nested Sign In found (fails in ~20 s naming the sign-in); vc.mjs reports what git shows after a cancelled box (landed = done, exit 0).
- 2026-12-19: SPB-242/243 review 1 (no High): M1 landed+window left exits 0; M2 "nothing" stated when step had started; M3 nested lookup cost (3000 el 18ms->1.6s, 10000 ->5.1s) and inner timeout rethrown; L1 detached HEAD read as landed; L2 combined pull landed with local work gone; L3 landed while unsettled; L4 open rebase; L5 unreachable server = NOT pushed; L6 git calls unbounded; L7 child form listed as dialog; L8 stale docs row. All sent back (fix round 1).
- 2026-12-19: SPB-242/243 review 2: M1 commit "COMMITTED AND PUSHED" exit 0 with changes still uncommitted (probe p1); M2 landed exit 0 while a window opened after the last look (p2); L1 true child Sign In missed by owner test (p3 child); L2 inner look adds 300 s hung wait; L3 wording/docs. Sent as final fix round 2; orchestrator re-runs probes p1/p2/p3 (scratchpad review-242-r2) then merges.
- 2026-12-19: re-ran round-2 probes myself (p1 fixed; p2 covered by vc.mjs re-look; p3 child shape = known limit). Merged bb3126a1; suites 1104/0, 17/0, 66/0. Released mendix-agentic 2.40.0 at dd22e81f (main, release, tag match; starter unchanged except notes, no starter release). Closed SPB-242, 243. Notes review running.
- 2026-12-19: 2.40.0 notes review found 8 misstatements + 5 omissions (chief: 11.17 connection commit/push not covered by SPB-243); corrected on main. Not filed as a ticket: documented known limit; the per-version sign-in (done on box 2) avoids it.

## Wave 7 (2026-12-21)

Josh asked for SPB-034, 075, 115, 125 and 200 this session. SPB-115 decision: proof copies opt out of workspace trust by default (Josh, 2026-12-21). Lanes: 034 = box 2 throwaway 11.12.6/7796; 125 = box 2 spb-072-proof 11.17; 075, 115, 200 = no Studio Pro. Titan Time (box 2 pid 3396) untouched.


- Wave 7 merged: SPB-115 (6f8e3538), SPB-075, SPB-125 (5190bf45), SPB-200 squashed (b81c6fd9, to keep the laptop address out of history), SPB-034. Each had two or three no-context reviews; I re-ran each final reviewer's probes on the final code before merging. Full suites on merged main: 1171 pass / 0 fail / 8 skipped; starter 19/0; tools 66/0.
- Released mendix-agentic 2.41.0 and mendix-starter 2.3.7 (^2.41.0) at 527b2b29: main, release and both tags checked with ls-remote. Notes review running.
- Closed SPB-034, 075, 115, 125. SPB-200 in-review: criterion 1 met only by a reconstruction from logs; waiting on Josh.
- Filed SPB-244 (Gate 5 11.12.x fallback via mx-check), SPB-245 (timing tests under parallel runs), SPB-246 (laptop sb-run loses output on a throw).
- Left for Josh: the throwaway's leftover Studio Pro staging (MM SPB Throwaway.mpr, AD one mxunit); spb-072-proof's dummy private value and modified App.mpr; spb-throwaway already trusted (doctor WARN); email/laptop/Brookfield address in earlier history (the email is also the plugins' author field).
- 2.41.0 / 2.3.7 notes corrected after the no-context notes review: Commit window route includes 11.17 when the server is ahead; commit.mjs warns by version; NOT SAVED applies to every version whose writes aren't known to save themselves, not just 11.12.2; SPB-200 proven on a stand-in only, with the Sign In / Error / Warning exceptions; the release runbook has no sweep fallback; more notes kinds; SPB-034 row-check details.
