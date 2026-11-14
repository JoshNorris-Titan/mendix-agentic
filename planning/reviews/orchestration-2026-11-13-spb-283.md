# SPB-283 orchestration (2026-11-13, evening)

Scope: SPB-283 only (guard-git refuses the suite's own scripts; absorbs parked SPB-251).
Rules carried over from today's SPB-265 run (not re-asked): non-WQ projects may commit+push; WebCoQuote never gets
tooling commits; one release; I own tickets/versions/changelog/release; moving `release` pre-approved; reviews by
fresh no-context agents; push from PowerShell. SPB-265 run is idle (SPB-269 in-review waiting on Josh).

## Plan
- One worktree implementer (owns hooks/guard-git.mjs, its tests, hooks/open-on-start.mjs comment, new sweep tool).
- Review (high, probing). Merge. Release mendix-agentic 2.0.1 (or 2.1.0). Roll out to BF/AM/DC (commit+push BF/AM, DC none), TT/WQ working tree.
- Before evidence: planning/reviews/spb-283-evidence/sweep.before.txt (79 refused).

## Status log
- Implementer launched (worktree agent) on SPB-283; SPB-283 in-progress; sweep.before.txt saved (79).
- Josh asked to stop: implementer stopped before editing anything (no worktree changes left). SPB-283 back to backlog pending Josh's call on removing guard-git. Session ended; no merge/release.
- Josh chose removal + Tier 1 deny rules only (reset, checkout, restore, clean, stash, switch). SPB-283 rewritten, in-progress. Session restarted: removal implementer launched (worktree).
- Implementer done: 6880d79 on worktree-agent-adbafdc8d89374505, 468/468 + 7/7. PowerShell deny form proven live. git.freeRepos retired (TT must delete). Upgrade must run twice. Reviewer next.
- Reviewer (no context, probing) launched on 6880d79.
- Review in: 1 HIGH (docs claim commit/push prompt; projects allow bare PowerShell -> no prompt; Josh's call stands, docs fixed, flag push-to-remote to Josh), 2 MED session-start note for missing rules, 3 MED TT git.freeRepos (rollout deletes), 4 README fence, 5 proof copies can't get rules, 6-9 low. Sent 1,2,4,5,6,7,8 + empty-file to implementer (round 1). Mine at release: CHANGELOG leads with 'run upgrade twice'; TT delete git.freeRepos.
- Fix round 1: c3224ff, 471/471 + 7/7 (session-start note, upgrade adds rules before source check, README moved, docs accurate). Fresh re-review launched. Round cap: after this, re-run probes myself and merge.
- Re-review: 1-8 met; MED regression (no project file -> no rules), README example wrong, claude-step refusal note. Sent as last round. After it: run review-283b/probe-upgrade.mjs myself, merge.
- MERGED to main (8c18c75 via merge). Main 473/473 (Bash) + 7/7. 2 PowerShell-only test failures pre-existing at c2eb957 (lint-register --command full-mode; open-on-start Bash quoting) -> file ticket. RELEASED suite 2.1.0 + starter 2.0.1 (be22cc7): main, release, tags pushed in order; lock ended.
- Rollout agents launched: BF+AM+DC (BF/AM commit+push, DC tree only), TT (tree only, delete git.freeRepos), WQ (tree only, list commit protections). Changelog reviewer launched.
- TT done: 2.1.0, 12 rules, freeRepos removed, doctor clear, tree only (workspace root not a repo). Marketplace clone lock collided once (SPB-280). I fixed 2 stale guard comments in TT workspace .claude/settings.json. main/.claude/settings.json comments stale too (checkout; Josh's Studio Pro commit; add to SPB-279). TT e2e loop still allowed (git -C tests). Bare PowerShell allow -> git -C main commit runs unprompted (Josh's decision).
- BF/AM/DC done: all 2.1.0, 12 rules, doctor ok (AM's pre-existing 'agent settings inside the checkout' warning). BF b939997 pushed, AM efa6e08 pushed, DC tree only. Parallel upgrades collided on the shared marketplace clone (SPB-280) — agents retried serially. Lesson: run upgrades one at a time.
- WQ done: 2.1.0, 12 rules, doctor clear, tree only, tooling untracked. Only commit protection left = CLAUDE.md wording (:76-79, version-control on Josh's ask) + tooling-never-tracked (:64-68); no deny/ask/hook. Kept as is (Josh: no extra protection needed; wording is behavioural). I fixed stale guard comment at WQ settings.json:89.
- CLOSED SPB-283 (finish run: nothing invalidated; follow-ups SPB-284/285 filed; SPB-279/280 notes). Notes fixed after changelog review (8f7d6bd). Session complete.

## SPB-286 (2026-11-14): deny -> ask
Josh: move the six git rules from deny to ask (approvable prompt). Same rules as above. Implementer (worktree) launched.
Rollout this time: ONE project at a time (SPB-280 clone collision).
- Implementer done: 51ac108 (worktree-agent-a20b02361bba3b15e), 475/475 + 8/8. Live proof: ask prompts over bare allow, refused headless, approved via prompt tool runs; bypassPermissions still asks. lib/git-deny.mjs -> git-ask.mjs. core.md 4,999 chars. Mine at release: plugin.json description 'git ask rules'. Reviewer launched.
- Review in: nothing blocking, 475/8 green, all criteria met. Sent: session-start note wrong for 2.1.0 state, live.mjs nests repos, docs-vs-proven labels, optional doctor info line. Mine: plugin.json description. After fix: re-run review-286/probe.mjs myself, merge, release 2.2.0, roll out serially.
- Fix round: e0249ef, 475/8. I re-ran review-286/probe.mjs (21 cases ok). MERGED. RELEASED suite 2.2.0 + starter 2.0.2 (cbed53f), main/release/tags in order, lock ended. Serial rollout agent (all 5) + changelog reviewer launched.
- Changelog review: 6 inexact + 8 omissions, fixed in 0670334. Real finding: window-launched hands-off runs (no -Print) now stall at the ask prompt instead of refusing; docs say refused -> SPB-287 (P2, ready). Waiting on serial rollout.
- Rollout 2.2.0 done serially, no collisions: all 5 on 2.2.0, rules in ask, doctor ok; BF 24906c0, AM a96702e pushed; DC/TT/WQ tree only. CLOSED SPB-286. Open: SPB-287 (P2), 284, 285.
