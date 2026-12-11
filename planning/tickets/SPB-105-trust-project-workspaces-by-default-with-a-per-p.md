---
id: SPB-105
title: Trust project workspaces by default, with a per-project opt-out
type: story
status: done
priority: P3
epic: 
estimate: M
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-105 — Trust project workspaces by default, with a per-project opt-out

## Context

From SPB-103 (2026-12-10): Josh decided every project workspace is trusted in Claude Code by default, and some projects opt out. Needs a setting in mendix-project.json for the opt-out and a step that trusts the workspace (it writes ~/.claude.json, which Josh has now approved for this).

## Acceptance criteria

- [x] mendix-project.json has a setting that opts a workspace out of trust; trusted is the default
- [x] A step (kickoff or onboarding) trusts the workspace in Claude Code unless it opts out, and leaves other projects' entries alone
- Moved to SPB-114: a hand session in a trusted workspace gets the project's allow list (not run live)
- [x] Shipped in a suite release, with a CHANGELOG note saying what a project must do

## Notes

- Evidence (criterion 1): plugins/mendix-agentic/lib/settings.mjs:150 `trustWorkspace: { value: true, kind: "boolean", wrongIs: false }`; README.md:137 settings row (a value other than true/false counts as false).
- Evidence (criterion 2): `planning/reviews/spb-105-evidence/round3-kickoff-trust-step.txt` runs kickoff.ps1's trust lines against a temp config: by default the workspace "is now trusted", C:/Other/Project's entry kept, backup written; a second kickoff "is trusted"; trustWorkspace false "opts out ... wasn't trusted", config unchanged, no backup; no config: a warning and nothing created. `round3-tests.txt` 37/37; `round3-probe-lock-spin.txt` and the orchestrator's re-run of reviewer A's probes (lock-spin error in 1.1 s, a held lock errors at 10 s, the first backup kept).
- Evidence (criterion 4): CHANGELOG 2.27.0 "What a project must do": kickoff now trusts the workspace; set "trustWorkspace": false before the first 2.27.0 kickoff to keep the old behaviour. Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Split (2026-12-11): 'a hand session in a trusted workspace gets the project's allow list' was not run live: SPB-114 (with SPB-104's live check). Also filed: SPB-115 (a proof-run opt-out default; trust state in workspace-doctor), SPB-116 (known limits: .claude.json rewrite not byte-for-byte, CLAUDE_CONFIG_DIR, hooks.json matcher anchoring, the gap before the rename).
