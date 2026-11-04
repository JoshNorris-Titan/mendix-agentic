---
id: SPB-137
title: Move Titan Time onto the suite
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-137 — Move Titan Time onto the suite

## Context

Split from SPB-102 (one ticket per project). Titan Time is first in the onboarding order. It
still runs on its own copies of skills, agents and mirror code that the suite now provides.
Until it moves, every suite fix has to be copied into it by hand, and its copies drift. The
workspace is `C:\Users\Josh\Mendix\Titan Time` (settings `.claude\mendix-project.json`, mirror
`ui\`). The proof copy is `C:\Users\Josh\Mendix\tt-proof`. The facts each step relies on are
in SPB-102's Notes: SPB-101 (how to declare the suite), SPB-103 (reviewer), SPB-105 (identity),
SPB-106 (jira, gate-1), SPB-109 (opt-ins), SPB-111 (CLAUDE.md cut), SPB-112 (settings, docs,
rules) and SPB-126 (mirror moves, `reviews/spb-126-sort/moves-titan-time.md`).

## Acceptance criteria

- [ ] The move is done on `tt-proof` first, with `workspace-doctor.mjs` and the mirror's tests run there, before the real workspace changes
- [ ] The workspace declares the suite from GitHub at `ref: "release"` with `autoUpdate: false`, enables only `mendix-agentic@mendix-agentic`, has it installed at project scope, and records the version with `upgrade-suite` (1.9.0 or later)
- [ ] `mendix-project.json` carries the settings from SPB-112's list: `jira` (site, `TT`, cloudId, server), `cloud.subdomain: "titantime100"`, `lint.enabled` with its register at `lint.register`, `identity.modules` and `identity.marker`, `reservedPorts`; `node <suite>/lib/settings.mjs` shows them read
- [ ] Its own `model-code-review` skill and `model-code-reviewer` agent are gone; their project-only rows (week vs invoice-month, the e2e selector grep, the named anonymous grant) are project rules
- [ ] Its project rules from SPB-112's list are in its own `CLAUDE.md`; what duplicates the suite core is cut, with the cut shown on the proof copy first; any `/gate-1` reference points at `mendix-agentic:gate-1-understand`
- [ ] `docs/log-nodes.md` and the known-noise section of `docs/environments.md` exist in the workspace
- [ ] The mirror runs on the suite's engine following `moves-titan-time.md`, including the `Core.Login` Anonymous default role; any test failures that remain are only the 8 known ones (TT-742/814/815/817 "before" proofs, 4 ProgressBar goldens), and they are filed as Titan Time's own work
- [ ] It is decided, and noted here, whether hands-off runs start from the installed release or keep `autonomous.loadPlugin`
- [ ] No file in the workspace is a private copy of a suite file (listed and checked against the suite)
- [ ] `workspace-doctor.mjs` passes in the real workspace, and a session started there loads the suite

## Notes

2026-11-04: Gate 1 at `reviews/spb-137-gate-1.html`, waiting on approval. Found while reading: the workspace's `.claude\{skills,commands,agents,lint-rules,tools}` are junctions into `main\.claude`, and 71 of those files are tracked in Titan Time's Mendix team repo, so retiring copies there is a team-visible change (Gate 1 question 2). Lint rules already sit at `<workspace>\.claude\lint-rules` (via the junction), where `lint-register.mjs` reads them.

**Gate 1 approved (2026-11-04), recommended answers:** (1) hands-off runs load the installed release, `autonomous.loadPlugin` goes; (2) the copies tracked in the team repo are removed on a branch Josh pushes himself; (3) the eight known preview test failures get a ticket here, labelled for Titan Time.

**Scope decision (Josh, 2026-11-04).** Three of Titan Time's copies still do what the suite can't yet: `screen-demo` (records the mirror and cloud dev, SPB-128), `pre-commit-check` (lint on 11.12, SPB-129) and the `guard-exec.sh` hook (blocks mxcli model writes, SPB-131). They stay in Titan Time until those ship, and SPB-142 removes them then. Everything else retires here. The criterion "no private copy of a suite file" reads as "none but those three".

**Sort of `main\.claude` (2026-11-04):**
- Retire (the suite replaces them): `agents/model-code-reviewer.md` (reviewer), `agents/model-porter.md` (`model-builder`), `commands/*` (all 9 are `lint-toolkit` references), `hooks/guard-git.py` (suite git guard), `hooks/pre-write-checkpoint.sh` (restore point), `skills/check-logs` and `skills/deployment-summary` (suite skills plus `cloud.subdomain` and the workspace docs), `skills/model-code-review`, `skills/next-task` (`next-ticket` plus `jira`).
- Keep for now (SPB-142): `skills/screen-demo`, `skills/pre-commit-check`, `hooks/guard-exec.sh`. Also `hooks/post-write-remind.sh`: its error-check nudge is the suite's error gate, but it carries Titan's mirrored-regions warning (sort row pc7, SPB-129).
- Titan Time's own (not suite copies, they stay): `skills/e2e-autofix`, `skills/ui-research`, `tools/*`, and `lint-rules/` (the place `mxcli lint` reads rules from by design; 28 match the suite's byte for byte, `conv010` is off, and the README's rows become the lint register).
