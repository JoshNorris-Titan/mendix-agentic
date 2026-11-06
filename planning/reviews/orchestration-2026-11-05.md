# SPB backlog orchestration (2026-11-05)

Josh's rules: skip Gate 1 / final approval, use rec answers, close when satisfied. Non-WQ projects: may commit+push, live proofs, create repos. WebCoQuote: agentic tooling NEVER committed; avoid WQ until SPB-169 (other session) closes. Up to 2 Studio Pros, different versions. One suite release per wave. Reviews: fresh no-context subagent per diff (not fork). I own ticket status + releases on main.

SP versions: TT/tt-proof/WQ/wq-proof 11.12.2 (7782/7787); BF/throwaway/spb-starter 11.12.6 (7795/7796/7797); AM 11.15.0 (7790).

## Wave 1 (launched, all marked in-progress)
- hooks (worktree): 116 154 155 133 132
- settings (worktree): 125 146 143 170
- starter + 11.12.6 lane (worktree): 118 124 136 162 120 161
- engine + 11.15 lane (worktree): 135 174 175 159
- AM mirror (direct, push): 179 160 167
- write guard (worktree): 131
- TT mirror (direct, push): 178 141 168 119 166 (166 engine fix as patch file)
- spikes on main (creates tickets): 107 115 158 171 157

## Done
- 107 115 157 158 171 (reviewed; fixed SPB-185/186 AC, BF mirror cred helper, BF env note 14410b8). Filed 183-186.
- NOTE: git push from Bash sandbox hangs — push from PowerShell.

## Reports in, under review
- settings branch worktree-agent-a7bd7c9724228ee2e (125 143 170 146). After release: TT mendix-project.json add keepInCheckout ["CLAUDE.md",".claude"] and nextTask {from:"jira"}; write AC back into 125/170; Notes on SPB-112/137 re next-task. File: prove next-task live; WQ/BF next-task choice.
- hooks branch worktree-agent-adb2f3b19a3a4e799 (116 154 155 133 132). File: prove behind-msg on real session; phase-exit timing flaky; drop TT/WQ system-prompt stopgap rules after upgrade.

- settings review done: sent fixes (doctor gitIgnored toplevel/tracked; next-task heading match; parked detection) back to agent. I must: release, TT keepInCheckout+nextTask, Notes on SPB-112/137 (keep TT /next-task via nextTask.from jira), copy AC into 125/170, 146 Notes.
- AM (a95e): 179 done (mirror 0209bb7), 160 done (5606175), 167 partial — ref set blocked by engine caption fallback; engine agent asked to fix caption fallback + runtime.ts:736 assoc list sv. After engine release: run `npm run diff -- --update-reference` in AM mirror, commit baselines, close 167; then delete zz-association-lists.json + D2 if engine fixes assoc. File: pull-offline.test.ts flaky timeout; AM users map Administrator->acct-admin minor. Review running.

- hooks review done (293/293): sent 4 small fixes back. After release: SPB-116 live proof = run suite session-start hook in BF/AM workspace (they record suite 1.10.0) and capture behind message. Write AC into 116/154/155/133/132 (blank).

- MERGED settings branch to main (4221e26). 125/170/143/146 in-review awaiting release (+TT settings for 143/146). 112/137 notes done.
- CLOSED 179, 160. AM nav roles fixed d3699a0 pushed. 167 waits on engine caption fix.
- Helper: scratchpad/tk.py spec.json (ac/tick/notes).

- MERGED hooks branch (6e1d6e4); 116/154/155/133/132 in-review (AC written). 116 needs live proof post-release.
- Starter branch worktree-agent-a1756a0afc7b3257a (161 120 162 118 124 136) under fresh review. spb-starter test commit made on its checked-out branch ticket/SPB-134-proof (pushed to local bare remote). Changelog frags in agent report (both plugins). File: suite error-check instructions only give 11.15 filters shape (error-gate.mjs:59, SKILL.md:39, model-reviewer.md:112, refs, check-all.mjs:69; starter whole-app checks need per-doc list on 11.12); re-test 11.12.2 auto-save (TT vs wq-proof disagree).
- W2 11.12.6 lane agent launched: 122 130 149 (worktree).

- Starter branch review: sent 5 fixes back (162 whole-app checks, writesSaveThemselves tested-only, app-run one line, create-mirror wrong-kind + no write on failed check).
- MERGED starter branch; 161 120 162 118 124 136 in-review. File: prove 11.12.6 whole-app batch error check per document type (starter manual-steps). STARTER needs release too.
- Engine branch worktree-agent-a51b38835591ce204 (174 159 135 175 + caption fallback + assoc list 5e64b69) under fresh review. 11.15 lane FREE. After release: AM drop zz-association-lists.json + D2, take ref set (167); WQ ui mendix pkg -> 11.12.2 (local only). File: 11.15 recheck of untested abilities (probe page); AM property-order.json stale (npm run oracle -- --write-order) + template lacks button icon/SnippetCall order; never-built app = PENDING not FAIL (Brookfield); research-notes line for 135/174. Wave-2 engine tickets (165, 172, 145, 173) AFTER engine merge.
- FILED 187-198 (follow-ups so far). Engine review: sent fixes 2-9 back (atlas gate/test, doctor false ok, caret, babel8, helper move, caption agree, TT 11.12 generate run, research-notes).
- 131 fixes at 1704704 (301/301); 2nd fresh review running. TT allowedPaths now ["theme/web","themesource/titan_theme/web",".claude/lint-rules",".claude/agent-memory","docs","tools"]. Changelog add: diag --fix/tui refused; runtime-built paths refused near checkout.
- 131 branch worktree-agent-a64d6dea2b4a41033 head 1ef3388: under fresh review. Changelog frag in report. After release: TT checkoutWrites.allowedPaths ["theme/web","themesource/titan_theme/web",".claude/lint-rules"]; WQ [".claude/lint-rules"] (local, uncommitted). File: Write/Edit into checkout decision; loop/pipe vars in guard-exec; .git/info/exclude helper.

## Later waves (+ new: 183 core cloud rules, 184 port reports, 185 kickoff script [trigger-gated], 186 checkout git hook)
- after 131 release: 142, 148 (TT), 153 (WQ, after 151+169)
- 11.12.6 lane on throwaway: 122, 130, 149 -> 150 (WQ), 156 (BF), 151 (needs 11.12.2 proof via tt-proof)
- engine: 165, 172, 145, 173
- WQ after 169: 150 152 153 180 181 182
- real-event: 117 (TT cloud dev), 121, 123 (WQ — skip)
- W2 branch worktree-agent-ad6b8f51e6ac00282 (122 462e017, 130 ddc0ff1, 149 fadc9c0; 321/321) under review. Frags in report. File: re-run DG2 strip test on 11.15; builder/gate-4 texts name events+editability; standard-mode styling (Atlas design props?) decision; starter kickoff option for mode; document conditional-visibility shape. Scratch dirs spb-149-proof-on/off deletable.
- W2 151 agent launched (11.12.2 lane on tt-proof).
- 156 (BF, 11.12.6) pending: launch after engine agent done w/ 11.15 (max 2 SP).
- 131: 2nd review found more bypasses; sent FINAL round (mdl string/comment scan, splat, nested shells, remove/write asymmetry flip, .NET, writers, xargs cwd); after it: I verify probe4/ev3 results myself, then merge (no 3rd full review — remaining = documented limits; SPB-186 is the second line). File ticket for link-in-same-command gap.
- MERGED W2 (122 130 149 in-review; filed 199-203) and 131 (3b96b69, in-review; filed 204).
- 151 branch worktree-agent-a354e2727d08e70d7 (d84f670, 76606ec; 322/322) under review; conflicts w/ hooks.json likely. Frag in report. File after: naming check on port widget names; builder-scope for port; port --instance message misleading; WQ retire post-port-remind.sh; 11.12.2 save evidence -> SPB-191.
- 156 BF agent launched (11.12.6 lane).
- REMAINING W1: engine fixes (a51b), TT mirror agent (ac60).
- MERGED engine (6910afa; 351/351 on main). 174 159 135 175 in-review. 156 -> backlog (blocked on BF BT-101/108, Josh's Studio Pro work).
- 169 DONE -> WQ open.
- 151: review not met; sent fixes (merge main, use shell-read, multi-port, continuation, heredoc FP, pending in Post, matcher exact, perf). Re-review after.
- W3 launched: engine 165+172 (worktree), suite misc 145 182 190 200 (worktree), 173 unstyled classes (AM 11.15 lane), WQ 180+181 (11.12.2 lane, local branch only).
- RELEASE after 151 merges: suite + starter bump, CHANGELOG from all fragments; then project settings (TT allowedPaths/keepInCheckout/nextTask; WQ allowedPaths local), SPB-116 live proof, 167 AM ref set, 150 WQ mode, 142/148/153 retire copies.
- 173 done (TT ui 59c2233, AM 0bdbb4e, WQ ui 98f6030 local mirror commit — tell Josh); review running; filed 205, 206.
- TT agent done: 178 (e880c3a), 141 (9cba3c1..08775d0), 168 (tt-proof 8e63a99), 119 (verdicts md), 166 (engine.patch NOT applied — apply into main before release if review OK). Review running incl. 18 pictures. File: DS hold identity (M13), generator assoc-path sort (TT-812), CheckBox label-after (M10), expr oracle tab badges (M12), S7 placement onChange/onEnter, pull copies fixtures/expr, TT notes DS_CustomerApproval_HasPending, TT Report_OnProject narrow grid.
- WQ ui mirror: 98f6030 committed by 173 agent (flag to Josh); my correction left UNCOMMITTED; classifier denies WQ commits — never commit there.
- RELEASED suite 1.18.0 / starter 1.4.0 at ef28dd9 (pushed). Changelog sources: scratchpad/suite-entry.md, starter-entry.md; release.py <suite> <starter|-> <dep>. Release review running.
- 151 reworked (af1e022, 359/359), 2nd review running; goes in 1.19.0 with 166 patch (if TT review OK) + wave 3. 151 live proof re-run needed on 11.12.2 when lane free.
- Rollout agents: TT (upgrade, settings, mirror, 142, 148, 189-TT, 116 proof), BF+AM (116 proof, upgrade, mirrors, 167 ref set). WQ rollout AFTER 180/181 agent finishes (local only): upgrade, allowedPaths, ui mendix 11.12.2, 150 mode on, 153 (minus post-port-remind until 151 ships), 189-WQ.
- After rollouts: close in-review tickets that only waited for release (125 170 154 155 133 132 161 120 162 118 124 136 122 130 149 131 174 159 135 175; 143/146 after TT settings; 116 after proof).
- Release review fixed: changelog wording, 1.17.0 late items pointed to, starter 1.4.1 (13 generate steps, ^1.18.0 — NB release.py: Windows argv strips '^', pass dep without caret and prefix in code). TAGS pushed: mendix-agentic--v1.18.0, mendix-starter--v1.4.1 (tags 1.11-1.17 never made). Tag future releases!
- 151 last round sent (loops/timeout/xargs prefixes, background deny, verify PostToolUseFailure semantics live, port-pre fail closed, MIRROR_WORKSPACE).
- STOPPED on usage limit. Suite-misc branch worktree-agent-a58827c8863cd9c5c has 145/182/190/200 committed (5 commits), unreviewed, agent died on rate limit.
- RESUMED after limit reset: WQ 180/181 (a54e), TT rollout (afb3), BF/AM rollout (a1f0), 151 (a354). Still to resume later: engine 165/172 (ad6a, + its subagent ab14 for 172 S6/S8/S9), TT review (af99). Suite misc (a588) branch has 145/182/190/200 committed -> needs fresh review, not resume.
- MERGED 151 (4d3aaa0), in-review; only the live tt-proof re-run left (11.12.2 lane). Filed 207-209. Resumed TT review (af99) + engine 165/172 (ad6a); suite-misc review launched (a1c8). Next release 1.19.0 = 151 + 145/182/190/200 + 166 patch (if TT review OK) + 165/172.
- 2026-11-05 late: Josh approved moving `release` per release (I move it). release -> f41fe9e (1.18.0). RELEASE ORDER: tag, push main, move release, push tag.
- Resumed: WQ 180/181 (told to move uncommitted model work off WQ main onto a local ticket branch), engine 172 (165 committed b7c0eb5), TT rollout (now incl. suite upgrade), BF/AM suite upgrade, suite-misc agent (review fixes 1,2,3,5,6,7 + merge main).
- TT ui follow-ups done: c404a09 (journey stuck week -> SPB-210, M14 CopyTasks), 331e541. Filed 210-219.
- BF + AM on suite 1.18.0 (bbba6e9, 3d452cf). CLOSED 116 118 120 122 124 125 130 131 132 133 135 136 143 146 149 154 155 159 161 162 167 170 174 175. Filed 220-225 (220 = WQ Anonymous has Administration.Administrator, P0, Josh in Studio Pro).
- WQ 180/181 done: 181 on local branch ticket/SPB-181 (0868ab6, ae18a1a) under fresh review; 180 no model change. WQ rollout agent launched (local only; 150, 153 minus post-port-remind, 189-WQ).
- TT rollout agent finishing suite upgrade + hook shims. Josh: merge TT branch SPB-142-retire-titan-tool-copies in Studio Pro; merge PR titan-time-e2e#197.
- WQ 181 review: DecryptString prefix bug (Outlook never connects) + callback text + connection deletion -> resume WQ agent a54eb77 AFTER WQ rollout agent (a572) frees 11.12.2 lane.
- WQ on 1.18.0 (local). 150/189 in-review pending fresh review; 153 waits on post-port-remind (next release). WQ agent resumed for 181 fix (11.12.2 lane). THEN: 151 live re-run on tt-proof.
- RELEASED 1.19.0 (d6e7f24; release+tag pushed in order). Rollout agent (4 projects; WQ local; closes 153) + release review running. 151 145 182 190 200 close after rollout. 165/172 -> 1.20.0 (engine agent ad6a still on 172).
- 165+172 done on worktree-agent-ad6a22f6bd99dab15 (b7c0eb5, 28464ba); TT branch spb-172-split-mixed-tests (206e2fe) to merge with 1.20.0; WQ trimmed copies in working tree. Review running. Then release 1.20.0 + rollout (TT merge branch).
- RELEASED 1.20.0 (85ba202, in order). Rollout agent (incl TT merge spb-172 branch) + release review running. Then close 165, 172; final summary.
- 2026-11-06 PASS COMPLETE: 1.20.0 rolled out to all four; closed 165 172 178 141 168 119 166. Board: 80 done, 2 in-review (142/148 wait on Josh merging TT branch + PR #197), 57 backlog (follow-ups + real-event/blocked: 117 121 123 156).
