---
id: SPB-137
title: Move Titan Time onto the suite
type: story
status: done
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

- [x] The move is done on `tt-proof` first, with `workspace-doctor.mjs` and the mirror's tests run there, before the real workspace changes
- [x] The workspace declares the suite from GitHub at `ref: "release"` with `autoUpdate: false`, enables only `mendix-agentic@mendix-agentic`, has it installed at project scope, and records the version with `upgrade-suite` (1.9.0 or later)
- [x] `mendix-project.json` carries the settings from SPB-112's list: `jira` (site, `TT`, cloudId, server), `cloud.subdomain: "titantime100"`, `lint.enabled` with its register at `lint.register`, `identity.modules` and `identity.marker`, `reservedPorts`; `node <suite>/lib/settings.mjs` shows them read
- [x] Its own `model-code-review` skill and `model-code-reviewer` agent are gone; their project-only rows (week vs invoice-month, the e2e selector grep, the named anonymous grant) are project rules
- [x] Its project rules from SPB-112's list are in its own `CLAUDE.md`; what duplicates the suite core is cut, with the cut shown on the proof copy first; any `/gate-1` reference points at `mendix-agentic:gate-1-understand`
- [x] `docs/log-nodes.md` and the known-noise section of `docs/environments.md` exist in the workspace
- [x] The mirror runs on the suite's engine following `moves-titan-time.md`, including the `Core.Login` Anonymous default role; any test failures that remain are only the 8 known ones (TT-742/814/815/817 "before" proofs, 4 ProgressBar goldens), and they are filed as Titan Time's own work
- [x] It is decided, and noted here, whether hands-off runs start from the installed release or keep `autonomous.loadPlugin`
- [x] No file in the workspace is a private copy of a suite file (listed and checked against the suite)
- [x] `workspace-doctor.mjs` passes in the real workspace, and a session started there loads the suite

## Notes

2026-11-04: Gate 1 at `reviews/spb-137-gate-1.html`, waiting on approval. Found while reading: the workspace's `.claude\{skills,commands,agents,lint-rules,tools}` are junctions into `main\.claude`, and 71 of those files are tracked in Titan Time's Mendix team repo, so retiring copies there is a team-visible change (Gate 1 question 2). Lint rules already sit at `<workspace>\.claude\lint-rules` (via the junction), where `lint-register.mjs` reads them.

**Gate 1 approved (2026-11-04), recommended answers:** (1) hands-off runs load the installed release, `autonomous.loadPlugin` goes; (2) the copies tracked in the team repo are removed on a branch Josh pushes himself; (3) the eight known preview test failures get a ticket here, labelled for Titan Time.

**Scope decision (Josh, 2026-11-04).** Three of Titan Time's copies still do what the suite can't yet: `screen-demo` (records the mirror and cloud dev, SPB-128), `pre-commit-check` (lint on 11.12, SPB-129) and the `guard-exec.sh` hook (blocks mxcli model writes, SPB-131). They stay in Titan Time until those ship, and SPB-142 removes them then. Everything else retires here. The criterion "no private copy of a suite file" reads as "none but those three".

**Sort of `main\.claude` (2026-11-04):**
- Retire (the suite replaces them): `agents/model-code-reviewer.md` (reviewer), `agents/model-porter.md` (`model-builder`), `commands/*` (all 9 are `lint-toolkit` references), `hooks/guard-git.py` (suite git guard), `hooks/pre-write-checkpoint.sh` (restore point), `skills/check-logs` and `skills/deployment-summary` (suite skills plus `cloud.subdomain` and the workspace docs), `skills/model-code-review`, `skills/next-task` (`next-ticket` plus `jira`).
- Keep for now (SPB-142): `skills/screen-demo`, `skills/pre-commit-check`, `hooks/guard-exec.sh`. Also `hooks/post-write-remind.sh`: its error-check nudge is the suite's error gate, but it carries Titan's mirrored-regions warning (sort row pc7, SPB-129).
- Titan Time's own (not suite copies, they stay): `skills/e2e-autofix`, `skills/ui-research`, `tools/*`, and `lint-rules/` (the place `mxcli lint` reads rules from by design; 28 match the suite's byte for byte, `conv010` is off, and the README's rows become the lint register).

**Proof (2026-11-04).** Done on a fresh copy, `C:\Users\Josh\Mendix\spb-137-proof\titan-time`, rather than `tt-proof` (a week stale and used for practice runs): `main` cloned and then mirrored byte for byte from the real checkout (dates included, since `css:verify` reads them), `ui` copied with SPB-126's moves replayed as a patch, and the workspace `.claude` with junctions into the copy's checkout. Evidence in `reviews/spb-137-evidence/`: `proof-doctor.txt` (ports and connection ok; WARN for `CLAUDE.md` and `.claude` in the checkout, SPB-143, and for the branch), `proof-mirror-tests.txt` (tsc 0, eslint 0, flows SAME 251), `proof-failures.txt` and `proof-vs-spb126.txt` (168 of 3,225 fail, the same 168 as SPB-126's after, 0 new). The CLAUDE.md cut (927 to 249 lines) is `claude-md-cut.md` and `new-main-CLAUDE.md`. Hooks: `guard-exec.sh`'s fail-closed git backstop removed (it required `guard-git.py`); tested: git passes, `mxcli exec` blocked.

**Blocker found (2026-11-04).** The suite's `guard-git` asks before every change in any non-Mendix repo, with no setting. Titan commits and pushes freely in `tests` and `ui`, and `e2e-autofix` commits unattended there, so the real switch would stall it. Proposed on `reviews/spb-137-proof-review.html`: a setting naming repos where changes don't ask, released before the real switch. Reviewer and mirror-template problems filed as SPB-144 and SPB-145. Waiting on Josh's answers on that page.

**Proof review approved (Josh, 2026-11-04), all recommendations:** (1) the CLAUDE.md cut as drafted; (2) the suite gets a setting naming repos where git changes don't ask, released before the real switch, in this ticket; (3) no plan stop (`workflow.skip: ["plan"]`); (4) no review for styling-only changes; (5) only Josh saves and runs in sessions he drives.

**Suite 1.10.0 released (2026-11-04).** `git.freeRepos` plus git-guard fixes for every project, after six fresh-context reviews (each found real gaps; the last ones need a non-git step first and are stated in the CHANGELOG as what the setting trusts). Older gaps the reviews found are SPB-147. 194 suite tests pass (`reviews/spb-137-evidence/suite-tests.txt`). Tag `mendix-agentic--v1.10.0`, `release` moved.

**Real move (2026-11-04).** Backups of every workspace file changed are in `reviews/spb-137-evidence/real-before/`.
- Workspace: `.claude\mendix-project.json` written (suite 1.10.0, the SPB-112 settings, `git.freeRepos: ["tests","ui"]`, `workflow.skip: ["plan"]`, `workflow.rules: ["main/CLAUDE.md"]`, no `autonomous.loadPlugin`); `.claude\settings.json` declares the GitHub marketplace at `release` with `autoUpdate: false`, enables only `mendix-agentic@mendix-agentic`, and drops the retired hooks; shims `guard-git.sh` and `pre-write-checkpoint.sh` removed; `docs\` holds `log-nodes.md`, `environments.md`, `lint-register.md`. `claude plugin install ... --scope project` done; `upgrade.mjs --check`: installed 1.10.0, recorded 1.10.0, newest 1.10.0. `settings.mjs problems`: none.
- Checkout `main`: the 22 retired files deleted, `CLAUDE.md` (the approved cut), `.claude\settings.json` and `.claude\hooks\guard-exec.sh` replaced. **Uncommitted on purpose**: the suite refuses CLI git changes in the model repo, so these ride in Josh's next Studio Pro commit (Gate 1 answer 2 asked for a branch; this keeps the same control, Josh choosing when the team sees it).
- Mirror `ui`: SPB-126's moves applied, engine check clean, committed and pushed as `97f875b`. Checks (`real-mirror-checks.txt`): tsc 0, eslint 0, flows SAME 251. Tests (`real-vs-spb126.txt`): 174 of 3,225 failed, 7 more than SPB-126's 168 and 1 fewer; the 7 were timeouts (a 10.9 s vs 10 s limit, two browser waits) and pass on a rerun (`real-rerun-timing.txt`), and the 1 is the dev-spike resolution test, which fails again on its own, as on SPB-126. So the result is SPB-126's: 160 failed before any of this, 8 came with the engine (SPB-141).
- Proof of the session: `real-session-start.txt` (a `claude -p` in the workspace lists `mendix-agentic:` skills, has the core, and reads `# Titan Time: project rules`). Git guard on the real workspace (`real-doctor-and-guard.txt`): commit and push in `tests` and `ui` allowed, `main` commit and `reset --hard` refused.
- Doctor (`real-doctor-and-guard.txt`): ports, connection and branch ok; 5 WARN for agent files in the checkout (`CLAUDE.md`, `.claude` tracked on purpose; `AGENTS.md`, `.mcp.json`, `.ai-context` gitignored), all SPB-143. The last criterion stays open until Josh says whether that counts.
- Personal skills `main` and `open-instance` (Titan only) moved to `~/.claude/skills-retired/`; `open-studio-pro` replaces them. The shared ones wait for the last project (SPB-102).

**Evidence approved (Josh, 2026-11-04):** the doctor's five agent-file warnings count as passing, SPB-143 covers them; close approved. Page: `reviews/spb-137-evidence.html`.

**Close-out review (2026-11-04).** Two fresh reviews of the workspace after the move. Fixed: `tt-instance.ps1` Tier-A list and `shared\` (a `sync` would have restored the old CLAUDE.md, hooks and agents; its doctor now passes, Tier-A current); the `commands` and `agents` junctions; a session opened inside `main\` has no suite, so `main\.claude\settings.json` denies git commit/push and the destructive forms there (30 rules; not `git -C * commit`, which the e2e loop uses), and both CLAUDE.md files say to start sessions at the workspace root; the workspace `CLAUDE.md` (loaded every session, missed at first) no longer names retired tools; the kept skills point at the suite's `check-logs` (with `--out`) and review; settings and shim comments. Backups in `reviews/spb-137-evidence/real-before/`. The long tail of stale mentions is SPB-148. Checkout now 27 uncommitted changes for Josh's Studio Pro commit; commit before any `tt-instance.ps1 new` (it clones committed files only).

Josh committed the checkout's changes from Studio Pro (2026-11-04, `78cb868b` "agentic updates", pushed); checkout clean, `tt-instance.ps1 doctor` passes.

SPB-146 (2026-11-05): Titan Time keeps /next-task through the suite's next-task skill by setting `"nextTask": { "from": "jira" }`; the suite skill hands over to next-ticket. Nothing in TT's own files needs to name next-task.
