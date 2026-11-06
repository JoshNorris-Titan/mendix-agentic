---
id: SPB-153
title: "Retire WebCoQuote's last four tool copies once the suite covers them"
type: task
status: in-progress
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

- [ ] 

## Notes

SPB-128 shipped in suite 1.13.0 (2026-11-04). The screen-demo setting WebCoQuote needs: `"screenDemo": { "target": "mirror", "mirrorPort": 5180 }` (proven on wq-proof in SPB-128). Its copy's `examples/jj4784-subtasks` batch is covered by the suite's `writing-a-demo.md` (A batch; grid helpers).

SPB-129 shipped in suite 1.14.0 (2026-11-04). WebCoQuote's settings, proven on wq-proof (`planning/reviews/spb-129-evidence/`): `"tests": { "unit": false }` and `"preCommit": { "checks": [{ "name": "Mirror checks", "run": "npm run gate", "cwd": "ui" }] }` (about 4 to 5 minutes). **Its lint rules must move:** they are only in the workspace's `.claude\lint-rules`, where mxcli never reads them, so its lint has run Mendix's built-in rules alone (63 findings on wq-proof; 453 with the rules beside the app). Copy them to `Sales-main\.claude\lint-rules` (already outside history: `/.claude/` is in Sales-main's `.git/info/exclude`); `lint-register.mjs` says `MISPLACED` until then. Its register accepts none of the 453; expect to triage them or accept by rule.

SPB-151 (merged 2026-11-05, ships in the next suite release): WebCoQuote can then drop its own post-port-remind.sh.
