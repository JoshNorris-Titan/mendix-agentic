# Autonomous session plan, 2026-12-10: 15 backlog tickets

Started 2026-12-09 (Josh: start now). Prepared 2026-12-09 from a triage of all 26 open tickets against suite 2.24.0. 
Machine: studio-box (DESKTOP-L443UJU). Studio Pro 11.12.6 is held by real Titan Time (pid 4268) and 11.15.0
by real Ameristar (pid 11332), and both stay untouched. 11.17.0 is free, and its only proof copy on disk is
`C:\Users\Josh\Mendix\spb-072-proof\ameristar` (apps.json `ameristar-1117`, MCP 7800). 11.12.2 is not installed.

## The 15

| # | Ticket | P | What | Lane |
|---|---|---|---|---|
| 1 | SPB-058 | P2 | Error gate: a refused `ped_create_document` isn't tracked and gets no save note (`hooks/after-tool.mjs:163-188`) | worktree A |
| 2 | SPB-049 | P2 | Open two apps on the same Studio Pro version at once: spike on 11.17 with two copies, then drop the refusal if it holds | 11.17 lane (3rd) |
| 3 | SPB-059 | P3 | require-approval: quoting the approval wording isn't an approval (`require-approval.mjs:36,81`) | worktree B |
| 4 | SPB-083 | P3 | require-approval: read-only `sed`/chained reads of the plan pass (`:41,68`) | worktree B |
| 5 | SPB-078 | P3 | "Josh commits from Studio Pro" text in suite and starter docs (6 files) | worktree C |
| 6 | SPB-062 | P3 | Trap row already shipped in 2.23.0; only the CHANGELOG line is missing | orchestrator, at release |
| 7 | SPB-085 | P3 | `commit.mjs`: any failed push parks with `pushRefusal` wording (`:120`); fix the 2.24.0 note | worktree D |
| 8 | SPB-044 | P3 | `open-app.ps1` token path vs `model.mjs:21`; port from the project file | worktree E |
| 9 | SPB-084 | P3 | Spike: does an untrusted workspace's allow list matter to hands-off runs? (`kickoff.ps1:136`) | worktree F (claude -p tests, no Studio Pro) |
| 10 | SPB-054 | P3 | Starter creates its scheduled events itself; B2 and "can't" text go | worktree G (starter) |
| 11 | SPB-081 | P3 | Decide: Gate 5 with unit tests not run (NO-PASSWORD), park or allow; implement | planning agent, then into worktree D/F |
| 12 | SPB-025 | P3 | Cancel: duplicate of SPB-048, with 0 failures in every full run since | orchestrator |
| 13 | SPB-060 | P3 | Decide: a hand session's model writes wait for the plan's approval? (recommended: keep as is) | planning agent |
| 14 | SPB-082 | P3 | spb-072-proof setup: unit-test password, `roleScreens: false`, drop `checkoutWrites` | 11.17 lane (1st) |
| 15 | SPB-086 | P3 | Hands-off run on 11.17.0 with `commitVia: git` (after 082) | 11.17 lane (2nd) |

## Left out, and why
- Needs 11.12.6 or 11.15 free (held by real checkouts) or proof copies not on this machine: SPB-042, 045, 050, 053, 079.
- Needs 11.12.2 (not installed here): SPB-056, 077.
- Waits on a real-world event: SPB-034, 075, 080.
- Touches project repos, two of them not on this machine: SPB-039.

## Waves
- **Wave 1 (parallel, about 7 agents):** worktrees A (058), B (059+083), C (078), D (085), E (044), F (084), G (054);
  the planning agent (081, 060); the 11.17 lane agent (082, then 086, then 049, in sequence, alone on 11.17).
- File-overlap guards: B owns `require-approval.mjs`; D owns `commit.mjs`/`vc-connection.mjs`; the 11.17 lane may
  change `config.mjs` only after D merges, and 049 owns the open-studio-pro launcher files after E merges
  (E's `planning/tools/open-app.ps1` vs 049's launch-core); C and G both touch starter docs, so C does the suite
  docs and G owns the starter files C would touch.
- **Releases:** suite 2.25.0 and starter release at the end of wave 1 (one per plugin); 049 may follow as 2.26.0.

## State
- [ ] Josh's answers to the up-front questions
- [ ] Wave 1 launched

## Josh's answers (2026-12-09)
- May close Titan Time's Studio Pro (only with nothing unsaved) for the 11.12.6 lane; reopen it after (C:\Users\josh52\open-1112.ps1).
- SPB-081 and SPB-060 left to Josh: dropped. Swapped in SPB-042 (spike) and SPB-053 (11.12.6 half; 11.15 half -> follow-up).
- SPB-049: drop the same-version refusal on 11.17 only until other versions are proven.
- Start now.

## Final agent layout (wave 1)
- A: SPB-058 + SPB-085 (hooks/after-tool, commit.mjs) - worktree
- B: SPB-059 + SPB-083 (require-approval.mjs) - worktree
- C: SPB-078 (suite docs + starter new-mendix-project/SKILL.md, scaffold-model-structure/SKILL.md) - worktree
- E: SPB-044 (planning/tools/open-app.ps1, model.mjs token path) - worktree
- F: SPB-084 spike (kickoff.ps1) - worktree
- L1 (11.17 lane): SPB-082 -> SPB-086 -> SPB-049 - worktree; no edits to commit.mjs, vc-connection.mjs, planning/tools/open-app.ps1, kickoff.ps1
- L2 (11.12.6 lane, closes Titan Time): SPB-054 -> SPB-042 -> SPB-053(11.12.6) - worktree; starter files except the two C owns
- Orchestrator: SPB-062 (CHANGELOG line), SPB-025 (cancel as duplicate of SPB-048)
- Wave 1 launched (7 agents: A, B, C, E, F, L1, L2). SPB-025 cancelled as duplicate.
- A reported: worktree-agent-a7094a02ee1df5949 (9d4ab9e SPB-058, 37420f0 SPB-085), tests 642/0 fail. Reviewer launched. Follow-up to file: capture a live 11.12.2 refused-create reply (P3).
- F reported: worktree-agent-a7cc9b8179a6e0221 17ce6a8 (SPB-084: untrusted workspace drops only allow list; no trust change; doc+guard test). Reviewer launched. Follow-ups for Josh: WebFetch/WebSearch in kickoff allowed list? trust per project?
- E reported: worktree-agent-a0d20601cc053f32a be3154f (SPB-044). Reviewer launched. Follow-up: planning prove-*/copy-client and suite probe-json-structures.mjs:58 read old spb-box token path; Brookfield dry-run on laptop.
- B reported: worktree-agent-a212e41cf937e5751 (b235327 SPB-059, 349c335 SPB-083), 642/0 fail. Reviewer (bypass probing) launched.
- C reported: worktree-agent-a7699e2ac38a6f462 e2f4b20 (SPB-078; evidence committed in worktree). Reviewer launched. Follow-up: core.md:30-32 + lib/settings.mjs:57 floor rule studio-pro-commit wording outdated since SPB-069.
- Review A: HIGH refused update cleared despite side effects; id-less write lost; loose matching. Sent back to A (round 1). SPB-085 met.
- Review E: no blocking bugs; medium unchecked modelPort + 5 lows sent back (round 1). Follow-up ticket: suite probe-json-structures.mjs:58 reads old spb-box token path.
- Review F: question answered; evidence not in repo, run.md log wording, one inferred claim, test too loose/literal. Sent back (round 1).
- Review B: CRITICAL forged approval via escaped options (\-i, $IFS, $'..', \-exec) + HIGH regression (wording only checked atPlan; cd work). Sent back (round 1). Do NOT merge B until re-reviewed.
- Review C: core.md/settings.mjs floor text contradicts new bullet; hands-off commit route missing in 4 docs; setup commit owner unclear; README/validate-project stale. Sent back (round 1).

## 2026-12-10 00:08 resume after reboot
- Machine rebooted 2026-12-09 23:50 (cause unknown); all Studio Pros closed. Titan Time reopened at sign-in (pid 11924). Real Ameristar 11.15 now CLOSED (tell Josh). Its checkout has a stale lock + staged vendorlib jar renames from before; untouched.
- State: A, B, C, F had uncommitted review fixes -> resumed. E fixes committed (417dc26) -> re-review launched. L1 no commits, 049 edits uncommitted, 086 evidence on main -> resumed. L2 054+053 committed, 042 in progress -> resumed (may close Titan Time again, must reopen).
- Re-review E: no blocking bugs; last small batch sent (empty JSON, cleanup on failed start, known limits). Merge after, no 3rd review.
- F fixes done: 0df87bc (evidence in repo, E8/E9 web probe observed, test pinned). Ready to merge. Criteria for SPB-084 in agent report (7 boxes). Follow-ups for Josh: WebSearch in kickoff $allowed? (WebFetch absent in -p); trust per workspace.
- E final: da76910; open-app tests 12/12. Ready to merge (plugin tests run 2 in planning/reviews/spb-044-evidence/plugin-tests-review-fixes.txt; main full run at merge covers it).
- B fixes: d10b187; all reviewer forgeries blocked; new rule: hands-off run refuses non-read shell commands naming plans from start. Round-2 review launched (bypass + false blocks on suite steps).
- C fixes done (11 files, uncommitted) -> asked to commit. Tests: starter 8/8; suite 635/644 with 3 timing flakes, pass alone.
- C committed 5584790. Ready to merge. Changelog: use first-report fragments + reworded floor-rule text note.
- A fixes: 692c681 (creates only; id-less guard; strict match); 645/0 fail. Round-2 review launched. Follow-up: capture live 11.12 create refusal replies (P3).
- L2 done: 61efc28 054, a814716 053, 200b833 042. Titan Time reopened (pid 13448, MCP 7782 ok). Reviewer launched. Follow-ups: 053 11.15 half; starter setup gets model service + write approval; restructure waits after module create/delete + removes themesource folder; mf-build refuse queued value-returning MF (opt); throwaway remote notes push (opt); apps.json throwaway path differs on studio-box. Starter release needed; starter dep ^2.20.0.
- Review A round 2: HIGH duplicate-name create clears a made doc; MEDIUM all-failed from reply alone / bare ERROR. Sent round 3 (final); orchestrator re-runs probe058.mjs after. SPB-085 clean. SPB-058 criterion 1 wording to adjust (creates only); SPB-085 criteria to write.
- L1 done: 082 (proof settings, no diff), 086 (git route works on 11.17, run AOX-1186 pushed bedf4bfc93; no config change), 049 commit 4941737 (side-by-side 11.17 only, launch lock all versions, port guard). Reviewer launched. Follow-ups: planning open-app.ps1 same-version refusal; run-app/ui.ps1 UIA FindAll timeouts on 11.17; hooks portOwner 8s vs netsh 25s on studio-box; Ameristar failing UT_ManagerRelease_Confirm_RefusesEmptyOrLongReason (project, not suite); dry-run warning for shared mcpPort.
- Review B round 2: 28 forgeries reached Gate 3. Sent FINAL round: # comment desync, PS typographic quotes, pl\ans/globs/cd into plans, isPlanFile aliases (::$DATA, \\?\); false blocks: template cp (regression), whole-word plans, globs for plain readers, grep \|. Out of scope -> known limits + follow-up ticket HMAC-signed approvals (approvals.mjs record via node, curl serve /approve, current-ticket swap, git/tar restore, env drop for gate.mjs, PATH shadowing).
- A final: 2718f73; 647/0 fail; orchestrator re-ran probe058.mjs: all safe (13/13b/16/17/17b kept; 10b/11b save note kept). READY TO MERGE. Changelog: A final report fragment.
- Review L2: no blocking bugs; send-back: show event folder claim, SPB-042 counts (19 not 27; 15s unproven; unrecorded claims; git fetch lead), add-email command form + fallback, manual-steps mx check, refusal messages, starter test assertions, prove-queue defaults. Release note: starter dep -> ^2.25.0. SPB-053 criterion 1 open for 11.15 -> follow-up.
- Review L1 (049): HIGH stranded port guard; MEDIUM netsh error -> false WRONG, revive 12-min kill < 22-min worst case, no port re-check in lock + missing shared-mcpPort dry-run note, shared model-token for two checkouts of one app; LOW guard creates empty Settings.sqlite, docs. Sent back (round 1). Ticket Notes: write 5 answers at close.
- B final d8b7de0: orchestrator re-ran harness (run): remaining forgeries = documented limits (git/tar/current-ticket swap) + cd step-2 (cd blocked; cwd rule verified by hand). MERGED. Follow-ups: HMAC-signed approvals (P1/P2); hand session shell can forge a plan's first approval (no Approvals section yet).
- Main after 044/084/078/058-085 merges: suite 651/657 pass 0 fail 6 skip; starter 8/8. (B merged after; full run again at release.)
- L2 fixes 244bc58 (suite 641/0, starter 12/12). MERGED. Changelog fragments: L2 first report + 244bc58 report.
- L1 fixes 45da331 (657/0; live recheck both copies PROVEN, no guard left). Focused re-review launched.
- Review 2 of 049 (45da331): medium guard/run-config clobber, one-shot netsh UNPROVEN; low worst-case undercount, env leak, revive comment/port, WhatIf text. Sent final round.
- All merged (049 last). Main: suite 680/686 0 fail 6 skip; starter 12/12. Changelogs + bumps written (2.25.0 / starter 2.2.0, dep ^2.25.0); changelog reviewer running.

## Close-out (2026-12-10)

Released mendix-agentic 2.25.0 and mendix-starter 2.2.0 at 3f71bef (main, `release` and both tags checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12. Changelogs corrected after a no-context changelog review (16 corrections; the starter's Sitting B8 row fixed).

Done with evidence (finish.js run for each): SPB-058, 085, 059, 083, 078, 044, 084, 082, 086, 049, 054, 042, 053, 062. Criteria written for the blank ones; SPB-058 narrowed to creates; SPB-049's 11.12.6 criterion now 11.17.0 (Josh's answer); SPB-053 narrowed to 11.12.6.

Follow-ups filed (all backlog): SPB-087 signed approvals (P2), SPB-088 hand-session first approval (P2), SPB-089 live 11.12 refused-create reply, SPB-090 old spb-box token path, SPB-091 Brookfield dry run, SPB-092 SPB-053's 11.15 half, SPB-093 side-by-side on 11.12.6/11.15, SPB-094 planning open-app.ps1 refusal, SPB-095 UIA FindAll timeouts on 11.17, SPB-096 portOwner 8 s, SPB-097 starter setup runs jobs.mjs, SPB-098 restructure waits + themesource, SPB-099 mf-build queued value-returning call, SPB-100 apps.json throwaway path, SPB-101 git-fetch lead, SPB-102 / SPB-103 decisions for Josh (WebSearch in kickoff, per-workspace trust).

Ready queue is now EMPTY: everything open is backlog. Still Josh's: SPB-081, SPB-060, SPB-102, SPB-103; real Ameristar's 11.15 Studio Pro closed by the reboot (stale App.mpr.lock, staged vendorlib jar renames, untouched).
