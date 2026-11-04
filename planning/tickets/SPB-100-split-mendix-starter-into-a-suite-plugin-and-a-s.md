---
id: SPB-100
title: Split mendix-starter into a suite plugin and a starter plugin
type: story
status: done
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-099]
requested_by: 
---

# SPB-100 — Split mendix-starter into a suite plugin and a starter plugin

## Context

Do the split decided in SPB-099 (record: `reviews/spb-099-proposal.html`, section 1), in the mendix-starter repo, which becomes mendix-agentic. The mendix-starter repo had uncommitted edits on 2026-11-03 (gate-2-plan, studio-pro-authoring, the mirror template's port and runtime); finish or commit them before splitting. The settings, the mirror's managed copy and the core instructions are their own tickets (SPB-109 to SPB-111). Pieces sorted into the suite from
outside the plugin come in; the starter's opinions become project settings the starter writes.

## Acceptance criteria

- [x] The mendix-starter repository started clean (no uncommitted work) and is renamed to mendix-agentic on GitHub and on disk
- [x] The marketplace `mendix-agentic` lists `plugins/mendix-agentic` (the suite, 1.0.0) and `plugins/mendix-starter`, each with its own version, changelog and `<plugin>--v<version>` tag
- [x] The starter declares a dependency on mendix-agentic 1.x, and turning the starter on turns the suite on
- [x] Nothing in the suite depends on a new-app setup step having run; what it needs comes from project settings
- [x] A new app made by the starter comes out on the suite and passes the starter's own checks (four connection-only checks not run, accepted by Josh; see Notes)
- [x] The lint and shortcut-command toolkit's shared parts are in the suite as an optional piece a project turns on (the parts that differ between projects moved to SPB-112)
- [x] The plugin tests pass, and a ticket runs end to end on the throwaway app with only the suite turned on

## Notes
Gate 1 approved 2026-11-03 (`reviews/spb-100-gate-1.html`): merging the drifted copies moved to its
own ticket, SPB-112 (that criterion is now there); Brookfield and Ameristar repointed now.

**Evidence (2026-11-03).**
- Clean start: mendix-starter had six uncommitted files and two untracked folders from 2026-10-22 to
  10-27 (findings never committed, including the plugin's own `mendix-layouts` skill). Josh chose to keep them:
  committed as `30ccd63`; the stray `app/` scratch repo deleted. `git status --short` empty before the split.
- Split: `9b3a0c4` in the mendix-agentic repo, 524 files, 481 of them renames (history kept).
  `.claude-plugin/marketplace.json` names `mendix-agentic` and lists `./plugins/mendix-agentic` (1.0.0)
  and `./plugins/mendix-starter` (1.0.0, `dependencies: [{name: mendix-agentic, version: ^1.0.0}]`), each
  with its own README and CHANGELOG. Tags not yet made (they wait for the proofs below).
- Rename: `gh repo rename` to `JoshNorris-Titan/mendix-agentic` (private; the old address answers as the new
  name), folder moved to `C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic`, remote updated, `git push`
  `aecd2f9..9b3a0c4 main -> main`.
- Dependency: `claude plugin install mendix-starter@mendix-agentic --scope project` in Brookfield, Ameristar,
  spb-starter and spb-starter-rehearsal each printed `(+ 1 dependency: mendix-agentic)`; `claude plugin list`
  shows both at 1.0.0, enabled, read from the repository folder. The old `mendix-starter` marketplace was removed.
- Nothing in the suite reaches into the starter: every relative import in both plugins resolves (66 checked, the
  3 "misses" are text add-layouts.mjs writes into a mirror); the unit-test runner and the shared workspace and
  connection helpers moved into the suite's `studio-pro-authoring/scripts`; the only suite mention of a starter
  file is the reviewer's optional pointer to `add-token-links`' design notes. The starter reaches the suite only
  through `scripts/suite.mjs`, tested in the repository layout and a simulated plugin cache (picks the highest
  version; refuses a path outside the suite). What the suite's defaults should be is SPB-109.
- Lint toolkit: `skills/lint-toolkit` (says it is off unless `lint.enabled`) with the four command guides
  identical in Titan Time and WebCoQuote, and `lint/rules/` with the 28 identical rule files (`cmp`).
- Tests: `node --test plugins/mendix-agentic/test/*.test.mjs`: 51 pass, 0 fail.
- Found on the way: Brookfield's and Ameristar's settings pointed at `C:\Users\Josh\Desktop\mendix-starter`,
  which no longer existed, so both had been running the cached 0.7.0. Repointing moves them to 1.0.0. Their
  settings change is committed in each workspace repo (`bb1ef97`, `1d84f28`), not pushed by me.
- spb-starter-rehearsal's settings still run a hook from studio-pro-box `box/hooks/require-approval.mjs`, which
  no longer exists; left alone (a test app).

**Cold review (2026-11-03, a fresh agent with none of this session's context, read-only).** No blocking
bugs; 51 tests pass; every starter `${CLAUDE_PLUGIN_ROOT}` path and `mendix-starter:` address resolves.
Its findings and what was done (`b8d7361`, pushed):
1. Brookfield's and Ameristar's manuals (and their mirrors' `CLAUDE.md`) still named `mendix-starter:<suite skill>`
   and the old unit-test path: fixed, 13 + 1 addresses each, committed in each repo (`9e2f150`, `11d8e1d`,
   `56f7c35`, `4742faf`; not pushed by me).
2. The suite's authoring guide pointed at starter-only files: `compile-theme.mjs` and `check-theme.mjs` moved into
   the suite (every project runs them after a style change); the rest now say they're the starter's.
3. `release-runbook` sent a suite-only project to a starter step: now says what to do without the starter.
4. An ambiguous `<plugin>` in scaffold-theme's layout check: now the starter's `${CLAUDE_PLUGIN_ROOT}`.
5. Starter docs named suite scripts by bare path: now say they're the suite's.
6. `suite.mjs` could pick a newer orphaned cache copy: running from the repository it uses the live suite beside
   it; from the cache it uses this project's installed version first (tested: a project pinned to 1.0.0 gets 1.0.0
   with 1.1.0 also cached; a project with no install gets the highest).
7. The model-service token folder is now `%LOCALAPPDATA%\mendix-agentic`: a Studio Pro opened by the old
   `open-app.ps1` needs reopening once before a hands-off run. Left as is.
8. Stale names and `plugin/` paths in templates, descriptions and `docs/`: fixed.

**Proof run (2026-11-03): SPB-079 hands-off on spb-starter with only the suite turned on.** The throwaway app
has no hands-off setup, so the run used spb-starter (Studio Pro 11.12.6), the starter's own test app. For the run
its settings had `mendix-starter@mendix-agentic` set to false (`claude plugin list`: disabled), restored after.
- `run.mjs SPB-079 --branch`: phase A 6m36s (plan approved by Josh on the review page), phase B (mirror approved
  by Josh), phase C 27m29s. Outcome `done: ticket/SPB-079 pushed at ae77a84c21`; gates file `{"5":"green","6":"green"}`.
- The sessions addressed the suite as `mendix-agentic:` (model-reviewer 299, plan-critic 97, gate-4 to gate-7,
  pre-commit-check, studio-pro-authoring) and never `mendix-starter:` (0 in the phase C log).
- Summary page: `http://127.0.0.1:8810/SPB-079/summary.html`; demo `served/SPB-079/demo.webm`.
- Found: phase B hung for 46 minutes because the mirror's dev server held the session's output open (SPB-113).
  Not caused by the split.

**New-app proof (2026-11-03), focused scope chosen by Josh.** App `SPB Agentic Proof` made with
`mx create-project` (11.12.6) in `C:\Users\Josh\Mendix\spb-agentic-proof\main`, committed to git there.
Two unattended sessions in the workspace ran the starter's own skill (`/mendix-starter:new-mendix-project`);
the ledger is the workspace's `work/setup.md`.
- Session 1 (both plugins passed with `--plugin-dir`), phase 1: check 1 passed (`claude plugin list` in the
  workspace: `mendix-agentic@mendix-agentic` and `mendix-starter@mendix-agentic` enabled at project scope; the
  starter install brought the suite); check 2 passed (the suite's guard blocked `git -C main commit`); check 5
  passed (ledger, private values 32 bytes). Blocked by permission prompts an unattended session can't answer:
  the workspace `git init`, `.mcp.json`, `.claude/mendix-project.json`, the template part of
  `.claude/settings.json`. Done by hand from the starter's templates, plus `enabledMcpjsonServers: ["mendix"]`.
  Expected in a normal kickoff, where Josh answers those prompts.
- Studio Pro opened with `tools/open-app.ps1 -App proof` (port 7799, MCP answered, 17 tools).
- Session 2 (no `--plugin-dir`): its init line listed `mendix-agentic` 1.0.0 and `mendix-starter` 1.0.0 from the
  repository folder, loaded from the workspace's own settings, and the project's `mendix` server connected.
  Check 3 (connection) passed. Model structure: three modules created, then Studio Pro's connection hung
  (SPB-114), so its checks 1, 2, 3 and 6 were not run (they use only the connection, which the split didn't
  touch; Josh accepted closing without them); check 4 (structure record) passed; check 5 (naming hook) passed,
  refusing `Main.SaveThing` with `NAME-FLOW-PREFIX`. Theme files: compile PASS (14 modules, 11.12.6's Sass) and
  theme checks 9 PASS / 0 FAIL, both run through `scripts/suite.mjs` into the suite.
- Found and fixed (`a685ea9`, pushed): the setup reads the starter's skills as plain files, where
  `${CLAUDE_PLUGIN_ROOT}` isn't filled in, and the session guessed the suite's folder for the naming-check command.
  Each starter skill that runs suite tools now says the placeholder is the starter's folder. The command as
  written, run from the starter, refuses the sample name as it should.

**Second cold review (2026-11-03, fresh agent, of `b8d7361` and `a685ea9`).** 51 tests pass; no broken code path.
Fixed in `9e6ada1`: `app-settings.md` and two theme templates still named `scaffold-theme/scripts/*-theme.mjs`;
`suite.mjs` ignored user-scope installs when choosing this project's version (now project/local, then user scope,
then the cache; tested: a user-scope 1.0.0 wins over a cached 1.1.0); the Paths note now gives the cache location;
`agent-brief-common.md` named an old manifest path; the starter's changelog now covers the follow-ups. Its point
that these changed shipped files without a version bump: 1.0.0 had never been tagged, so they are part of 1.0.0.

**Release.** Tags `mendix-agentic--v1.0.0` and `mendix-starter--v1.0.0` on `9e6ada1`, pushed (`git ls-remote
--tags origin` lists both). `claude plugin marketplace update mendix-agentic` ran; the cached 1.0.0 copies still
hold the mid-work snapshot because Claude Code refreshes a cache only on a version change. Every project reads
this directory marketplace live from the repository (`claude plugin list`: "Read from: ...\mendix-agentic\plugins\..."),
so nothing uses the stale cache today; from now on each release bumps its version (SPB-101).
