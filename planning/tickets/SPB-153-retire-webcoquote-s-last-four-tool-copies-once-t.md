---
id: SPB-153
title: "Retire WebCoQuote's last four tool copies once the suite covers them"
type: task
status: done
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [webcoquote]
depends_on: [SPB-128, SPB-129, SPB-131, SPB-151]
requested_by: 
---

# SPB-153 — Retire WebCoQuote's last four tool copies once the suite covers them

## Context

SPB-138 moved WebCoQuote onto the suite (1.10.0) but kept four of its own tools because the suite couldn't yet do what they do: `.claude\skills\screen-demo` (records the mirror on port 5180; SPB-128), `.claude\skills\pre-commit-check` (11.12, no unit tests, mirror checks; SPB-129), `.claude\hooks\guard-exec.sh` (blocks mxcli and docker model writes; SPB-131) and `.claude\hooks\post-port-remind.sh` (the reminder after `npm run port --apply`; SPB-151). When each ships, WebCoQuote sets the new settings, the copy is removed from its workspace `.claude` (nothing is in `Sales-main`), and `CLAUDE.md` *Layout* and the gates stop naming it. Titan Time's equivalent is SPB-142.

## Acceptance criteria

- [x] WebCoQuote sets the settings the suite's versions need: `screenDemo` (mirror, 5180), `tests.unit: false`, `preCommit.checks` (Mirror checks), `checkoutWrites.allowedPaths` [".claude/lint-rules"]
- [x] The `screen-demo`, `pre-commit-check` and `guard-exec.sh` copies are removed from the workspace `.claude`, with `guard-exec.sh`'s hook entry
- [x] `post-port-remind.sh` is removed with its hook entry (waits for the suite release that carries SPB-151)
- [x] `CLAUDE.md` *Layout* and the gates (and README, `.ai-context`) stop naming the retired copies
- [x] Local edits only, nothing committed (WebCoQuote's tooling is never committed)

## Notes

2026-11-05, with the WebCoQuote rollout of 1.18.0 (pre-approved, recommended options taken): three copies retired, moved to `~\.claude\skills-retired\webcoquote-spb-153\` (the place SPB-102/138 used) rather than deleted; settings added; `CLAUDE.md`, `README.md` and three `.ai-context` skills point at the suite's versions. The installed 1.18.0 `guard-exec.mjs` with WebCoQuote's settings refuses mxcli exec / docker / -c CREATE / init and shell writes into Sales-main, allows `.claude/lint-rules` writes, mxcli lint and search (`planning/reviews/spb-153-evidence/webcoquote-guard-exec-proof.txt`). `post-port-remind.sh` stays: SPB-151 is merged but not in 1.18.0. Evidence: `planning/reviews/spb-153-evidence/webcoquote.txt`. Ticket stays in progress for the last box.


SPB-128 shipped in suite 1.13.0 (2026-11-04). The screen-demo setting WebCoQuote needs: `"screenDemo": { "target": "mirror", "mirrorPort": 5180 }` (proven on wq-proof in SPB-128). Its copy's `examples/jj4784-subtasks` batch is covered by the suite's `writing-a-demo.md` (A batch; grid helpers).

SPB-129 shipped in suite 1.14.0 (2026-11-04). WebCoQuote's settings, proven on wq-proof (`planning/reviews/spb-129-evidence/`): `"tests": { "unit": false }` and `"preCommit": { "checks": [{ "name": "Mirror checks", "run": "npm run gate", "cwd": "ui" }] }` (about 4 to 5 minutes). **Its lint rules must move:** they are only in the workspace's `.claude\lint-rules`, where mxcli never reads them, so its lint has run Mendix's built-in rules alone (63 findings on wq-proof; 453 with the rules beside the app). Copy them to `Sales-main\.claude\lint-rules` (already outside history: `/.claude/` is in Sales-main's `.git/info/exclude`); `lint-register.mjs` says `MISPLACED` until then. Its register accepts none of the 453; expect to triage them or accept by rule.

SPB-151 (merged 2026-11-05, ships in the next suite release): WebCoQuote can then drop its own post-port-remind.sh.

Review 2026-11-05: the suite's guard refuses everything the retired guard-exec.sh refused and allows everything it allowed (19 commands, both shells; stricter on .claude/settings.json); screen-demo and pre-commit-check behaviour covered by the suite. The review found preCommit.checks running `npm run gate` would block every commit and park every hands-off run while SPB-152's 35 failures stand (and duplicated CLAUDE.md's 'when Gate 2 touched ui' rule); the orchestrator removed preCommit.checks (local) - re-add once SPB-152 is fixed, as a check that reads the background result. README's 'no .claude' line corrected to keep the lint rules. Remaining: post-port-remind.sh goes with the next suite release (SPB-151).

Closed 2026-11-06: with 1.19.0 (SPB-151) WebCoQuote's post-port-remind.sh moved to C:/Users/Josh/.claude/skills-retired/webcoquote-spb-153/hooks/ and its hook entry removed (local, uncommitted - WebCoQuote tooling is never committed). All four tool copies retired; doctor All clear (planning/reviews/spb-153-evidence/webcoquote-1.19.0-diff.txt, rollout-1.19.0/webcoquote.txt).
