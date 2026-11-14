---
id: SPB-286
title: "Move the suite's six git rules from deny to ask so Josh can approve one at the prompt"
type: task
status: done
priority: P1
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, git]
depends_on: []
requested_by: 
---

# SPB-286 — Move the suite's six git rules from deny to ask so Josh can approve one at the prompt

## Context

SPB-283 (suite 2.1.0, 2026-11-13) replaced guard-git with twelve `permissions.deny` rules: `Bash(git <cmd>:*)` and
`PowerShell(git <cmd>:*)` for reset, checkout, restore, clean, stash and switch. A deny can't be approved at the
prompt, so a plain `git switch <branch>` or `git checkout -b` is refused everywhere, test and side repos included.
Josh doesn't want that (2026-11-14): he wants those commands to prompt, so he can approve one. Claude Code checks
deny, then ask, then allow, so an ask rule should still prompt in projects that allow bare `Bash`/`PowerShell`. In a
hands-off (headless) run nobody can approve, so an ask is refused there, which keeps unattended work protected.

## Acceptance criteria

- [x] The suite's list (`plugins/mendix-agentic/lib/git-deny.mjs`, renamed if that reads better) is written to
      `permissions.ask` instead of `permissions.deny`: the same twelve rules.
- [x] The upgrade moves a project over: removes exactly the suite's twelve entries from `permissions.deny` (never any
      other deny entry), adds any missing ones to `permissions.ask`, keeps everything else, is idempotent, and still
      works for folder-source copies and a missing project file as in 2.1.0.
- [x] Workspace doctor and session start check `permissions.ask` for the twelve and flag any of the suite's twelve
      still left in `permissions.deny`.
- [x] Proven live on the current Claude Code: with a bare `"Bash"` and `"PowerShell"` allow (as the starter has), an
      ask rule for `git switch` makes the call wait for approval rather than run (interactive) and is refused in a
      headless `claude -p` run; evidence in `planning/reviews/spb-286-evidence/`.
- [x] Docs, starter scaffold check 2 and template comment, research notes (+ .html) describe ask rules; tests updated
      and added (move from deny, other deny entries kept, idempotent, doctor flags leftovers); all tests green.
- [x] Shipped as mendix-agentic 2.2.0 (and starter patch if its text changes); CHANGELOG leads with what a project must
      do; all five projects upgraded one at a time per their rules (Brookfield/Ameristar commit+push; Titan Time,
      WebCoQuote, DataConnect working tree only).

## Notes


### Evidence (2026-11-14)

- Code: commits 51ac108 + e0249ef (merged --no-ff). `lib/git-deny.mjs` → `lib/git-ask.mjs`; upgrade moves exactly the
  suite's twelve from deny to ask (other deny entries kept, idempotent, folder copies and missing project file covered);
  doctor `== git ask rules ==` warns on missing/leftover and lists a project's own six-command denies as info; session
  start `gitRulesNote`. Tests in suite-version, preflight, core, hooks, starter-workspace.
- Live proof (Claude Code 2.1.325, headless, bare Bash/PowerShell allow): `planning/reviews/spb-286-evidence/summary.txt`
  and `live-runs.*.txt` — ask: not run, change kept; control: ran; ask + approving prompt tool: ran; bypassPermissions:
  not run; 2.1.0 deny + approver: refused, approver never asked.
- Tests on main: 475/475 suite, 8/8 starter (Git Bash).
- Review (fresh, no context): nothing blocking; 4 small fixes done in e0249ef; I re-ran the reviewer's 21-case probe
  (scratchpad review-286/probe.mjs) on e0249ef, all as expected.
- Release: mendix-agentic 2.2.0 + mendix-starter 2.0.2 (cbed53f), main/release/tags pushed in order. Changelog review →
  notes fixed in 0670334.
- Rollout, one at a time (`spb-286-evidence/rollout/<project>/`): all five on 2.2.0, twelve moved to ask, doctor ok.
  Brookfield 24906c0 and Ameristar a96702e pushed; DataConnect, Titan Time, WebCoQuote working tree only. TT and WQ
  settings comments updated.
- Follow-up: SPB-287 (window-launched hands-off runs wait at the ask prompt; unattended docs say refused).
