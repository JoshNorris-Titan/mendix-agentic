# Autonomous session — 2026-12-10 (prepared, not launched)

## Scope
Every open SPB ticket except SPB-107 (in progress in another session). Includes SPB-108/109/110
(on origin/main only until this copy syncs). SPB-087/088 cancelled earlier today.

## Josh's answers
- **Start:** wait until SPB-107 is committed and closed, then run in this copy.
- **Studio Pro:** one lane per version (11.12.6, 11.15, 11.17), throwaway/proof copies only, never two of one version.
- **Projects:** commit + push to ticket branches only (never a protected main); WebCoQuote edits stay
  in the working tree uncommitted, every file listed.
- **Outward:** studio-box runs and release pushes are fine; never post to Jira or any team system;
  prove Jira behaviour by refusals only.
- **Releases:** one per wave (default). Release branch moves every release (repo CLAUDE.md rule).
- **Rollout:** none — each project takes releases itself (memory: no-rollout-tickets).

## Before launch
- [ ] SPB-107 closed and its edits committed
- [ ] This copy synced with origin/main (currently ahead 1 / behind 1; backup push failing)
- [ ] `.claude/worktrees/` in .gitignore
- [ ] Triage table in (Explore agent running)

## Machine
This session runs ON studio-box (DESKTOP-L443UJU). Studio Pro here: 11.12.6, 11.15.0, 11.17.0 (no 11.12.2).
Throwaway here is `C:\Users\josh52\Mendix\spb-throwaway` (apps.json/CLAUDE.md say the laptop path — SPB-100).
Laptop-only: Brookfield, WebCoQuote, DataConnect, Purchasing, tt-proof (11.12.2), ameristar-proof copies.
SPB-107 WIP now auto-committed (4853ad1); still waiting for it to close. Local .next-id=107 vs origin 110:
sync before filing any ticket.

## Waves (draft)
**Wave 1 (6 agents)**
- A worktree: SPB-104 + SPB-105 + SPB-108 (kickoff.ps1, workspace-trust test, settings.mjs, gate-6, hook).
  105 inverts the "never trust a workspace" test (kickoff.ps1:137-139, test :46-48). 108 suite part only.
- B worktree: SPB-106 + SPB-109 + SPB-110 (gate-2/4/5 skills, screen-demo). Suite part only.
- C worktree: SPB-090 + SPB-100 + SPB-094 + SPB-096 (planning/tools token path, apps.json per-machine, open-app.ps1; app-identity portOwner).
- Lane 11.12.6 (throwaway 7796): SPB-101 -> SPB-098 -> SPB-089.
- Lane 11.15 (new Ameristar proof copy on studio-box, local bare remote + mx_metadata notes; real Ameristar/Talon closed): SPB-045 -> SPB-092 -> SPB-050 (recommended answer to its decision).
- Lane 11.17 (spb-072-proof 7800): SPB-095.
**Wave 2**
- SPB-097 starter; SPB-056 + SPB-099 mf-build (11.12.6 + 11.15 + 11.17 lanes); SPB-093 side-by-side (after 094);
  SPB-039 (Ameristar ticket branch here; Titan Time already clean).
**Laptop-only** — Josh chose "reach the laptop over SSH"; laptop `codingjosh` (100.82.30.15) is up on
Tailscale but port 22 times out (no OpenSSH server). Fallback: leave open as follow-up tickets unless
Josh turns on the laptop's SSH server before launch: SPB-091 Brookfield dry run, SPB-077 (11.12.2), SPB-056's 11.12.2 part,
  SPB-039's three laptop projects, WebCoQuote CLAUDE.md edits for SPB-108/109/110.
**Held, waiting on a real event**: SPB-034, SPB-075, SPB-079, SPB-080.
Releases: end of wave 1, end of wave 2.

## Log
- 2026-12-10 "go": SPB-107 still in progress (its session mid-release of 2.26.0, uncommitted bump). Launched
  code-only worktree agents A (104/105/108), B (106/109/110), C (090/094/096/100); tickets set in-progress.
  Brought SPB-108-110 + .next-id=110 from origin/main into the working tree. SPB-091 now depends_on SPB-090.
  HOLD: Studio Pro lanes (11.12.6 / 11.15 / 11.17) and every merge until SPB-107 is released and done.
  Laptop SSH not on yet — recheck before wave 2.
- SPB-107 done, 2.26.0 released (tag + release = 2535aa4). Copy synced (ahead 1).
- Studio Pro at that point: Titan Time 11.12.6 (sign-in open) and real Ameristar 11.15 (automation mode, in use).
  So 11.12.6 and 11.15 lanes blocked — asked Josh. Launched 11.17 lane: SPB-095 on spb-072-proof (7800).
- Agent B (106/109/110) reported: commits 144f03c 4fa164e 577d5c8 on worktree-agent-a46efcfbf49ced920; reviewer running.
  Follow-ups to file: MENDIX_MX override for gate-result; --no-logic check against Gate 3 tier; run.md note on extra app start.
- Josh: close both. Closed Titan Time (11.12.6) and real Ameristar (11.15) gracefully; no lock files left.
  TODO after lanes: reopen Titan Time (task "Open Studio Pro (Titan Time)" / open-1112.ps1); Ameristar was on demand, leave closed.
- Launched 11.12.6 lane (101 -> 098 -> 089, throwaway C:\Users\josh52\Mendix\spb-throwaway, 7796) and
  11.15 lane (045 -> 092 -> 050, new proof copy C:\Users\Josh\Mendix\spb-1115-proof, 7790).
- Agent A (104/105/108) reported: e517e50 a6a0c21 dfda6f8 on worktree-agent-a195bea50ace03f6f; cherry-pick onto main
  (branch base 994fc05 conflicts only in ticket files). Reviewer running. Unproven live: SPB-104 #2, SPB-105 #3.
  Follow-ups: live check of 104+105 on a proof copy; proof-run opt-out default; trust state in doctor; WQ side of 108.
- Agent C (090/094/096/100) reported: 03d4de6 0953b38 9610f6e 8904a38 on worktree-agent-a6f38b293fb09b108. Reviewer running.
  Edits CLAUDE.md (throwaway per machine, open-app side by side). Changelog: nothing for projects; preflight waits up to 39 s.
  Follow-ups: delete old spb-box token files; phase-exit timing flake; side-by-side test cover open-app.ps1;
  move other proof entries in apps.json to ~/ when made on the box.
- Reviewer B: blocker (crashed unit-test run recorded as ran) + 7 more; sent back to agent B (strict: failed tests block Gate 5 for logic).
- 11:48 studio-box REBOOTED; all 6 agents stopped. Titan Time reopened at sign-in on 7782; closed again (Josh's earlier "close both").
  Resumed all six by SendMessage. Main synced with origin. Unknown leftover worktree dir agent-a8b1916abde17d2e6 (not ours?) — leave.
  TODO after 11.12.6 lane: reopen Titan Time.
- Reviewer A: no blockers. Sent back: trust-write race + backup overwrite, settings/guard disagreement on mistyped values,
  Jira comment refusal widened (edit/transition with comment, any jira comment tool), wording nits.
  Live criteria SPB-104 #2 and SPB-105 #3 NOT met -> split into a follow-up live-check ticket at close.
  Timing flake seen: sign-in-box.test.mjs "live stand-in window" (passes alone). Backup push timing out (ETIMEDOUT) — watch.
- Reviewer C (resumed after reboot) reviewed only the last commit (SPB-094) and called model-token.mjs / model-preflight.mjs
  "older code" — they are SPB-090 / SPB-096. Its probes still found: preflight worst case 90-94 s > 90 s hook limit (SPB-096),
  tokenFileFor path escape / LOCALAPPDATA unset / non-numeric port (SPB-090), 4 open-app.ps1 home/node nits. Sent all to agent C.
  NEED: a fresh full-range review (03d4de6~1..HEAD) with per-criterion table for 090/096/100 after agent C's round 2.
- Agent 11.17 (SPB-095) reported: db564da on worktree-agent-a2c44cbad13e3111c; Studio Pro closed. 11.17 port setting left at 7800 (was 7801).
  !! The 11:48 restart was a CRASH (Kernel-Power 41), ~60 s after the agent SUSPENDED its 11.17 Studio Pro to force a timeout.
  Rule for all agents from now: never suspend a process. Reviewer D running.
  Follow-ups: route other scripts' searches through Find-Uia; spike hard per-search timeout; investigate crash; spb-072-proof branch has model errors.
- Agent B round 2: 102c986 2fec6bb; reviewer B re-checking.
- Reviewer B round 2: blocker fixed; sent FINAL round (decisions-file tier fail-closed, exit 3 with 0 tests, "-x" reason, optional E).
  After it: I re-run review-b probes myself, then merge. Changelog: `<gate> green` refuses extra words.
- Reviewer D (SPB-095): PS 5.1 swallows property-getter timeouts (filters never retry), Collapse() masks friendly error,
  run-app overruns TimeoutSec. Sent 1,2,4,5 back. Follow-ups: Find-TopMenu checked only for Run on 11.17; other scripts' raw FindAll;
  real-world trigger of the timeout never reproduced (only by suspending).

## 2026-12-11
- studio-box: 3 bugchecks 0x1A/0x41792 (12/09 23:50, 12/10 11:10, 12/10 12:28) -> RAM/driver suspect; restart 13:02 for a memory
  diagnostic (Merger Doctor session); power-off 12/11 09:07; boot 09:09. No memtest result logged. Josh: carry on LIGHTER —
  one Studio Pro at a time, agents run only affected test files, full suite once on main after each merge, commit early.
- Lane states: 11.12.6: SPB-098 3d2147a, SPB-089 8ec9687 committed; SPB-101 findings uncommitted (fetch-log.mjs, evidence s1-s3).
  11.15: SPB-045 01c53b4; SPB-092 evidence, uncommitted; SPB-050 in progress -> RESUMED (has the Studio Pro slot).
  11.17 SPB-095 round-2 edits uncommitted -> RESUMED, no Studio Pro.
  Titan Time open at sign-in (7782). 11.12.6 lane must wait for the slot + Titan Time close.
- SPB-106/109/110: I re-ran review-b probes on 76d4314: all A/B/C fixed. Known limit: tier text "cosmetic / logic" and
  "cosmetic, then logic after fix" read as cosmetic -> follow-up ticket. MERGED to main as 8943a6e. Full suite on main running.
- A round 2 (62e99be, 0627906): reviewer A re-reviewing. C round 2 (d097dec 50f6fac 51e1705 36d8ec6): fresh full-range reviewer E.
- Reviewer A round 2: N1 trust-lock infinite spin (must fix), N3 comment writes via other jira tools, N2 reads refused, N5 lock
  takeover at 10 s, backup across calls. FINAL round sent to agent A. Known limits to document: N4 matcher anchoring, N6 microsecond gap,
  6 byte-for-byte, 9 interactive CLAUDE_CONFIG_DIR.
- Reviewer D round 2 on 4b9f7d9: regression — Read-Uia throws ElementNotAvailable for windows closing mid-check (kills good starts).
  FINAL round sent to SPB-095 agent (plus NotSupported sentinel, stop wording, Invoke wrap). 11.17 re-proof of final commit needed
  when the Studio Pro slot is free (one Studio Pro at a time). Follow-ups: Assert-Front/Front + Get-Message reads.
- Main full suite after 8943a6e: 703 tests, 697 pass, 0 fail, 6 skipped (SPB-106-evidence/main-after-merge-full-suite.txt).
- SPB-095 round 3 (5eae5b1): I re-ran review-d probe-findui-2 (patched line 56): A-G all pass. MERGED to main. Affected tests on
  main 42/42. Still needed before release: run-app start/stop re-proof on 11.17 with the merged code when the slot is free.
- Josh: I may close any Studio Pro on studio-box THIS SESSION ONLY (future sessions will compete) — not saved to memory.
- SPB-104/105/108 round 3 (2ae6a64, 55492c9): I re-ran review-a probes (lock-spin error 1.1 s; held lock error 10 s; first backup
  kept; all comment writes deny; reads allow). MERGED. Affected tests on main 64/64.
- Reviewer E (full range 090/094/096/100): preflight deadline counted from preflight() not process start (~95-106 s > 90 s), open-app
  no taken-port/RAM check on side-by-side versions, netsh skipped => misleading "nothing listening", model.mjs not using readModelToken,
  writer/reader token-name mismatch, nits. FINAL round sent to agent C.
- Titan Time's sign-in Studio Pro (pid 12072) never opened the app: "Oops! Access is denied" from FileLocker.IsLocked ->
  Process.HasExited on the stale lock's PID after the crash (details orchestration-evidence/titan-time-oops-2026-12-11.txt).
  Closed it; no lock left. FOLLOW-UP TICKET: sign-in opener after an unclean restart.
- 11.15 lane reported: 01c53b4 SPB-045, 60ae6b9 SPB-092, cb02f15 SPB-050 (answer No + refuse; proven on 11.15 via sp-merge.ps1).
  !! The agent's attempt to give itself a guard pass for vc.mjs end-to-end was REFUSED by the permission check; it did not work
  around it. Tell Josh; do not redo. Proof copy C:\Users\Josh\Mendix\spb-1115-proof (+ bare remote), apps.json entry ameristar-1115-proof.
  Follow-ups: SPB-050 on 11.12.6 + vc.mjs end to end with Josh's real pass; private constants with no value count as commit errors
  but mx check/check-all miss them; 15 s gap between module creates (SPB-042 hang seen on 11.15).
  Reviewer F running. 11.12.6 lane resumed with the Studio Pro slot (SPB-101 to finish).
- SPB-090/094/096/100 round 3 (f6de373 19e340f 6ce741d ebba8fb 75d3949): I re-ran review-e probes (token/home/port checks pass;
  budget probe models old code — new test pins worst case <= 85 s from process start). MERGED. Tests on main 110/110.
  Follow-ups: apps.json entry with no mpr exits 0 after an error; reserved names (CON...) pass the token rule.
- 11.12.6 lane done: 3d2147a SPB-098, 8ec9687 SPB-089, fa65551 SPB-101 (verdict: fetch not shown either way; 15 s gap stays).
  Studio Pro closed, port 7782. Reviewer G running. Follow-ups: spike with auto git fetch off; repro/prove scripts use paced().
- SPB-095 11.17 re-proof agent launched (has the Studio Pro slot).
- Reviewer F (045/092/050): no blocker, Yes never pressed. Sent back: sp-commit.ps1 (hands-off commit.mjs route) still stalls on the
  Warning; Warning after Commit window unhandled; tested-limits 11.15 row overclaims CE7038; wording nits. 045 and 092 met.
  Follow-ups: SPB-050 on 11.12.6 + vc.mjs end to end with Josh's pass; does 11.17 connection commit go through over errors.
  Release TODO: regenerate research-notes.html.
- SPB-095 re-proven on real 11.17 with main's code (plugins unchanged 79fac2d..1c05c75): menu lookup 28-84 ms vs 308-462 ms, start reports the errors dialog (exit 1, 24 s), ui.ps1 closes it, stop 'already stopped' exit 0. Studio Pro closed. Evidence SPB-095-evidence/main-1117-*. Studio Pro slot free.
- Reviewer G (098/089/101): SPB-089 met; SPB-101 verdict supported (Fisher p=0.209). SPB-098: partial rmSync loses themesource
  (near-blocker), settle skipped on error paths, reused/relative hold dir overwrites, restore deletes user files; doc overstatements.
  Sent back to the 11.12.6 lane agent (fakes only).
- 045/092/050 round 2 (0377cd3, a84d53f): I re-ran the 13-case fake-window probe: Yes never pressed, messages honest. MERGED.
  CLASH on main: SPB-050's ui.ps1 code breaks SPB-095's rules -> 3 failures (uia-find x2, input-lock). Agent merging main + fixing.
  DO NOT release until main is green. Follow-up: sp-commit Wait-Dialog reads .Current.Name (folded into the fix).
- 098/089/101 round 2 (cd48595 b7be34a f165494): I re-ran review-g probes: P1 checkout whole + clean, P2 gap 0, P3 set aside,
  P4 distinct paths, P5 holdDir saved; fetch-log edges fixed. MERGED (6f5b167; research-notes conflict: kept both lanes' entries).
  Tests 97/97. Waiting: 050 agent fixing uia-find/input-lock clash; then full suite, release 2.27.0.
- 050 round 3 (666fc72) MERGED (2d602a4). Full suite on main c203baf: 776 / 770 pass / 0 fail / 6 skipped.
- Changelog reviewed by fresh agent (21 findings, all taken in). RELEASED mendix-agentic 2.27.0: 67face0 = main = release = tag.
  research-notes.html regenerated. Next: close wave-1 tickets with evidence + file follow-ups (ticket agent), then wave 2.
- Wave 1 close-out agent launched (17 tickets + 18 follow-ups).
- Wave 2: laptop SSH still closed. Launched SPB-056+099 lane (holds the Studio Pro slot; 11.12.6 + 11.15; tt-proof 11.12.2 is laptop-only)
  and SPB-097 lane (fakes only). SPB-093 HELD: needs two Studio Pros at once, against Josh's one-at-a-time rule after the crashes.
- SPB-039: Ameristar done on local branch ticket/SPB-039-drop-checkoutwrites (3f98a56), not pushed (team remote); Ameristar back on main.
  Titan Time already clean. WebCoQuote, DataConnect, Purchasing are laptop-only.
- Wave 1 CLOSED (c441f30): 17 done, follow-ups SPB-112..130. SPB-130 (prove-module-pace old token path; planning tests 2 fail on main)
  fixed by me (uncommitted, 33/33 planning tests), fresh reviewer running. Lesson: release check must also run planning/tools tests.
- SPB-130 fixed + closed (c011e6a, fresh review clean, planning tests 33/33); SPB-131 filed (release steps run planning tests).
- SPB-097 done on branch (3312af4 8b6b9ad e59fcc1 ea0fade): setup approval for model writes, revive --model-service, starter docs.
  Fresh reviewer H running. Live proof needed on throwaway after merge (open w/o model service, revive, approval start, jobs, end).
  Starter release needed too (dependency raised to the suite version that ships it).
- Reviewer H (097): no blocker; write gate held every limit. Sent back: revive closes a slow-but-alive model service (single 15 s ping);
  resume/final pass don't re-run revive --model-service; ended:""/false and a truncated record can reopen the approval; port 8810
  collision (mcpPort 7810); app id uniqueness; revive close on stale lock in the MCP-answers path; doc nits.
  (Scratchpad withdrawn by the harness: this repo file is now the only copy of these notes.)
- SPB-097 round 2 (9167a84 2ae8f32 c9e6b6e 9b9f704 18e3b3f 4bec44d 5d5fa4a): all 9 points fixed; reviewer I re-reviewing new code.
- SPB-099 (471fb8f) + SPB-056 (202ce43) done: queued value-returning call refused (reads return type live; spec needs mcp port);
  mf-build proven per step kind on 11.12.6 + 11.15.0; fixes: relativeMiddlePoint on 11.12.x, depth fallback in readDocument, --compare.
  tt-proof (11.12.2) unmet -> laptop follow-up. Studio Pro closed, ports 7782/7790. Reviewer J running.
  Follow-ups: scripts still sending depth (app-run, find-affected-tests, probe-*); re-prove access-rules/ds-smoke on 11.12.6; SPB-099 on 11.17.
- Reviewer J (099/056): no blocker; refusal holds on all shapes. Sent back: relativeMiddlePoint sent to unproven 11.12.2 (limit to 11.12.6,
  fix overclaims); prove-mf-build-steps no cleanup on failure; readByPaths unbounded (1043 calls) + ds-smoke swallows; 11.17 doc; compare nit.
- Reviewer I (097 round 2): no blocker. Sent back round 3: final pass could force-stop Josh's unsaved Studio Pro; kept/default ports
  unvalidated (regression); concurrent start/end undoes end (8/40); id/port collision gaps; rename retry; worst-case ceiling; nits.
- 099/056 round 2 (14cf41c, c839f0f): relativeMiddlePoint 11.12.6 only; prove script finally + stand-in marker + real-checkout refusal;
  readDocument batched (25 paths/call, 200 calls/120 s budget, ReadBudgetError; 1043 -> 45 calls); ds-smoke READ FAILED. 15/15 + 7/7.
  Sent back for a LIVE 11.12.6 proof of the batched read, forced-failure cleanup, ds-smoke/access-rules (Studio Pro slot free).
- 097 round 3 (6a02f81 455d040 277855b 0e0a798 fb8aec5 4140a8d ae55a51): end marker wins races; ports validated; id kept across --off;
  revive --no-force (never force-stops; NOT-CLOSED handed to Josh); final pass asks Josh to confirm saved. 165 tests pass. Reviewer K on round 3.
  Live proof after merge: + an unsaved edit -> --no-force gives NOT-CLOSED.
- 099/056 live on 11.12.6 (cc42023, fa42fd1): ALL PASS; path reads 4-14 calls/flow; forced throw cleaned up; crash + rerun removed
  leftovers via marker; access-rules clean; ds-smoke can't run on 11.12.6 (no ProjectSecurity) -> NOT SUPPORTED exit 2. Studio Pro closed,
  port 7782, throwaway clean. Reviewer L on round 2 commits. Studio Pro slot FREE.
- Reviewer K (097 round 3): no blocker; end marker / --no-force / final pass sound. Round 4 sent: setup-ids own-id exemption regression,
  --off loses ports, workspace copy takes original's id; nits. Told the agent this is the last round; I check round 4 myself by probes.
- Reviewer L (099/056 round 2): no blocker. Last round sent: ds-smoke regex swallows child read failure (exit 0); batch index fallback
  mis-assigns a dropped path; uncaught reads exit with the 'differences/flagged' code; 200-call cap too tight; nits. I verify by probes.
- 056 round 3 (26d8050): I re-ran review-l probes: dropped path errors, 150-entity DM ok (171 calls), build-numbered 11.12.6 ok,
  compare read failure exit 2, ds-smoke READ FAILED exit 2. mf-build 18/18. MERGED 23490ea. Waiting: 097 round 4.
- 2026-12-11 11:09 studio-box blue-screened again (0x1A 0x41792, 4th; dump 121126-12078-01.dmp) while the 2.28.0 pre-release full
  suite ran on main 7754303. The crash zeroed .git/refs/heads/main and .git/index: restored main from its reflog to 7754303
  (fsck clean; broken copies in scratchpad/git-crash-backup), index rebuilt with git reset (working tree untouched).
- PAUSED at Josh's request. State: main 7754303 = origin/main 44f10b3 + merges 23490ea (SPB-099/056) and 7754303 (SPB-097), NOT pushed,
  NOT released. To resume: check no other zeroed files; full suite (plugin + planning/tools) on main; changelog for 2.28.0 + starter
  release (dependency on 2.28.0); fresh changelog reviewer; release steps; live SPB-097 proof on the throwaway; close 056/099/097.
  Held: SPB-093 (needs two Studio Pros). Laptop parts wait on SSH.
- RESUMED. Zeroed-file scan: only a just-created worktree (agent-af78..., 0 own commits, 428 zeroed tracked files) -> restored from git.
  4th crash had no Studio Pro and ~7.5 GB used -> hardware, noted on SPB-119 (0f7fac3). Pre-release suite re-running at
  --test-concurrency=2 (plugin + starter + planning tools). Changelog drafter running for 2.28.0 + starter.
- 11:47 Josh removed one RAM stick (now 1x8 GB, ChannelB DIMM1) and asked to load the box to test for crashes: lighter rule LIFTED.
  Running together: pre-release suite (concurrency 2), changelog reviewer, SPB-097 live proof (throwaway 11.12.6; may close Titan
  Time), SPB-093 side-by-side on 11.15 (two Ameristar copies). Memory logged by C:\ProgramData\memlog. Reopen Titan Time at the end.
- Pre-release suite at 0f7fac3 (plugin+starter+planning, concurrency 2, under load): 867 / 861 / 0 fail / 6 skipped. No crash so far.
  Changelog reviewer: 16 findings taken in; doc/header fixes 92bd4c9 (reviewed). Filed SPB-132 (setup-approval scope), SPB-133
  (compare connect exit). Release 2.28.0 + starter 2.3.0 HELD for the SPB-097 live proof.
- SPB-097 live proof on 11.12.6 throwaway: ALL PASS (revive --model-service reopen, --no-force left unsaved Studio Pro open,
  event in Core/997 with mx check 0, end refuses). Titan Time's Studio Pro closed for it (to reopen at the end). Tokens redacted.
- RELEASED mendix-agentic 2.28.0 + mendix-starter 2.3.0 (dependency ^2.28.0): 086160c = main = release = both tags.
  Close-out agent for 056/099/097 running. Still running: SPB-093 on 11.15.
- 056/099/097 CLOSED (46f09aa); follow-ups SPB-134..143. Remaining: SPB-093 (11.15 running), SPB-039 (Ameristar done; laptop parts),
  reopen Titan Time, final report.
- SPB-093 11.15 round (7db6188..df87ae7): side-by-side PROVEN on two Ameristar copies (both PROVEN, prefs OK moved neither, close
  either, joint launch, same-app refusal); 11.15.0 added to SIDE_BY_SIDE_VERSIONS. Box low point 846 MB free with 3 Studio Pros, NO crash.
  Agent sent on to 11.12.6 (two throwaway copies). Reviewer M on the 11.15 commits.
- Reviewer M (093 11.15): no blocker, one-constant change read everywhere. Sent back: stale 11.17-only docs (open-studio-pro
  SKILL.md:133, CLAUDE.md:121 + Ameristar para), close-writes-port claim only proven for B, guard-never-fired note, a test assertion.
  For Josh: with 11.15 side-by-side, Ameristar + Talon can now be open together on the 8 GB box (1.5 GB floor checked at launch only).
- SPB-093 11.12.6 round (dc8d800..37ac4ea): PROVEN on two throwaway copies; list now 11.12.6/11.15.0/11.17.0; review-M fixes in.
  Peak this round 2.53 GB free. Reviewer N running. Titan Time reopened via its sign-in task (no other Studio Pro open).
- Reviewer N: 2 blockers (revive + open-studio-pro tests assumed 11.12.6 not side by side / read the machine row), docs, and the box's
  open-1112.ps1 closing other 11.12.6 Studio Pros (filed SPB-144). Fixed 7e2cf31 (I re-ran: 53/53). MERGED 7245e55.
  Full suite at default concurrency running (load test, Titan Time open); 2.29.0 changelog with fresh reviewer.
- Suite at 7245e55 default concurrency (load test): 867/861/0/6, 4 min, NO crash. RELEASED mendix-agentic 2.29.0 (689fa49 = main =
  release = tag); changelog reviewed (11 findings taken in). SPB-093 DONE; follow-ups SPB-145..148.
  Backlog left: laptop-only (SPB-091, 077, 039 rest, 117, 134), held for real events (034, 075, 079, 080), new follow-ups.
- LAPTOP over SSH (studio-box key ~/.ssh/codingjosh, Host codingjosh). Laptop's own repo has stale uncommitted 2.23.0 work: untouched;
  fresh clone mendix-agentic-sb used instead. sb-run.ps1 runs scripts in Josh's desktop session (scheduled task). Wi-Fi dropped once.
  SPB-039 DONE (DataConnect + Purchasing block removed, backups in Mendix\_sb-backups). SPB-117: postComments set; CLAUDE.md sections
  restored because WebCoQuote is on 2.25.0 (blocked until it takes >= 2.27.0). Agent running SPB-077 -> 134 -> 091 on the laptop.
- Laptop agent: SPB-077 (Save All proven on 11.12.2), SPB-134 (11.12.2: relativeMiddlePoint; retrieve range refused; all else proven),
  SPB-091 (Brookfield dry run: token found, doctor all clear; Brookfield untouched; 177 staged template files uncommitted there).
  Laptop Studio Pros closed, ports restored (11.12.2 7787, 11.12.6 7782). Branch fetched by bundle (f8458d2 1ddfcaa 8793101).
  Reviewer O running. Then merge, release 2.30.0, close 077/134/091.
- Reviewer O on sb-laptop-tickets: no blockers; 3 should-fix (probe not re-runnable, SPB-134 crit 4 release not done, starter
  migrations.md range advice stale) + 9 nits. Sent back to laptop agent. Josh asked to commit Brookfield: chose "everything via Studio
  Pro, local only, no push". Laptop agent doing that first (commit-only button, never CommitandPush), then the fixes in a worktree here.
- 2.30.0 + starter 2.3.1 shipped (e77aba6). SPB-077/134/091 done. Brookfield committed after clearing errors (new Main.Home_Web home,
  IsValid flows, widgets, design props) BUT Studio Pro's "Commit locally" pushed it to the Team Server as a1586b6 "changes".
  Josh: leave it. Bug ticket filed for the commit-locally route.
