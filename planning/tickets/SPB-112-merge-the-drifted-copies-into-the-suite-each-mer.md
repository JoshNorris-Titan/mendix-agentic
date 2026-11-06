---
id: SPB-112
title: Merge the drifted copies into the suite, each merge shown to Josh
type: story
status: done
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-112 — Merge the drifted copies into the suite, each merge shown to Josh

## Context

SPB-098 found the same skills improved separately in different places, and SPB-100's Gate 1 moved the
merging out of the split so each merge's judgement (what is general, what is a project's own) is shown to
Josh. Until this runs, the suite keeps the plugin's own copies, which is what the projects run today.

The copies (newest first by file date, from SPB-098's Notes): the personal `mendix-microflow-format`
(newer than the suite's); Titan Time's `deployment-summary`, `pre-commit-check`, `screen-demo` and
`model-code-review` skill and reviewer agent; WebCoQuote's `pre-commit-check`, `screen-demo` and
`model-code-review` skill and reviewer agent. Also from SPB-100: the toolkit commands that differ between
Titan Time and WebCoQuote (`explore`, `snippet`, `validate-project`, `create-entity`), the lint rules README
and `conv010`; the per-project "open Studio Pro" launchers (`open-instance`, `main`, `webcoquote`), which
become one suite launcher reading `mendix-project.json`; and `ticket-change-summary`, which folds into
`gate-7-summary`.

## Acceptance criteria

- [x] Each copy's differences from the suite are listed and sorted as general (into the suite), the project's own (a project rule or setting), or obsolete, on a local page Josh approves before anything merges
- [x] The approved general changes are in the suite, released as a new suite version with a changelog entry
- [x] The toolkit's differing commands are in `lint-toolkit` with project names replaced by settings
- [x] One suite launcher opens a project's checkout in Studio Pro from its settings, shown on the throwaway app
- [x] `ticket-change-summary`'s job is part of `gate-7-summary`
- [x] Removing the copies is on SPB-102's list: personal copies each once the last project using it is on the suite (Gate 1 decision, 2026-11-03), project copies with each project's move

## Notes


SPB-105 (2026-11-03, suite 1.3.0) put suite versions of these project copies in place; merge or retire them here: Titan Time `main/tools/check_role_visibility.py`, `page_edit_ledger.py`, `check_page_order.py`, `check_page_semantics.py` (suite: `role-visibility.mjs`, `page-guard.mjs` and the page-write hooks) and its `model-porter` agent; WebCoQuote's `model-builder` agent and `wq-instance.ps1 doctor` / `uptodate` (suite: `model-builder`, `workspace-doctor.mjs`, `checkout-current.mjs`). Titan Time's `npm run port` page writes go through `pg_patch_page` and will now get the suite's before-records too.

SPB-106 close-out (2026-11-03): the suite now has `next-ticket`, `my-tickets` and `gate-1-understand` (1.4.0). Add to the copies to retire: Titan Time's `main/.claude/skills/next-task`, WebCoQuote's `.claude/skills/jira-board`, and the bug-hypothesis, outward-wording and commit-key paragraphs in WebCoQuote's `CLAUDE.md` (and Titan Time's bug paragraph, `main/CLAUDE.md` ~118), each replaced by the suite's version.

**Gate 1 approved 2026-11-03** (`reviews/spb-112-gate-1.html`), all recommendations: (1) personal copies are deleted in SPB-102, each once the last project using it is on the suite, not here; (2) the Demo App's `demo` / `open-demo-instance` launchers stay personal and untouched; (3) mirror machinery is out (SPB-126).

**The sort (2026-11-03).** Five read-only agents compared each copy with the suite (`diff -r`, both sides read). Their rows are condensed on `reviews/spb-112-sort.html` (86 rows: 56 suite, 20 project, 10 out of date; already-covered items summed per group), generated from `reviews/spb-112-sort/rows.py` by `build.py`. Findings outside the copies: the personal `mendix-microflow-format` is older than the suite's (SPB-098 read a `__pycache__` date); neither Titan Time nor WebCoQuote sets `jira`, `cloud` or `lint` in `mendix-project.json`; `gate-7-summary` depends on the personal `ticket-change-summary`; `cloud.subdomain` is read by `fetch-logs.mjs` and `builds.mjs` but missing from `lib/settings.mjs` defaults. Waiting for Josh's approval, with questions on splitting the behaviour changes out.

**Sort approved 2026-11-03**, no marks changed, all recommendations: screen demo targets, pre-commit on 11.12, screen-edit safety and write guards become their own tickets; the project rows go to SPB-102.

**Evidence (2026-11-03, suite 1.8.0).**
- Merges: four agents applied the approved "this ticket" rows (`reviews/spb-112-sort.html`) to the suite; per-row changes are in the 1.8.0 CHANGELOG entry. New settings in `lib/settings.mjs` and the README table: `branch`, `launch.args`, `launch.minFreeRamGB`, `lint.exclude`, `cloud.subdomain`.
- Toolkit (criterion 3): `lint-toolkit/reference/explore.md`, `snippet.md`, `validate-project.md`, `create-entity.md`, `mxcli-limits.md`; app path from `lib/settings.mjs mprPath`, modules from `identity.modules`; `lint-register.mjs --command` builds `mxcli lint ... --exclude <lint.exclude>`; conv010 ships in `lint/rules/`.
- Launcher (criterion 4): `skills/open-studio-pro`. Live on the throwaway (11.12.6, 7796) with a new `spb-throwaway/.claude/mendix-project.json` (excluded in its `.git/info/exclude`): Settings.sqlite backed up, lock held by studiopro 33328, MCP answered with 17 tools and the app open (`reviews/spb-112-launch.txt`). A second `-WhatIf` refused: already open, port listening (`reviews/spb-112-launch-refuse.txt`). `planning/tools/open-app.ps1` left as is: it serves research apps without settings and passes automation mode and a model-service token the personal launcher deliberately doesn't.
- Change summary (criterion 5): `gate-7-summary/reference/block-shape.md` (the shape, with REMOVED) and `reference/after-commit.md` ("what changed for <KEY>-<n>" from history); `SKILL.md` no longer points at the personal skill.
- Tests: `node --test plugins/mendix-agentic/test/*.test.mjs` 183/183 pass (`reviews/spb-112-tests.txt`), with new `open-studio-pro.test.mjs`, a lint-register exclude test and a screen-demo selector test.
- Fresh-context review (high) of `git diff 3821f54 -- plugins/`: 3 should-fix, 5 nits. Fixed: (1) the "unsaved before 11.15" cutoff contradicted tested-limits (11.12.6 saves) — now older than 11.12.6, and access reductions "proven only on 11.15"; (2) the branch warning fired on every ticket branch — ticket branches (`<KEY>-<n>` anywhere in the name) never warn; (3) `pick`/`pickNth` waited 30 s for a missing popup header — guarded and capped; (4) preflight now passes `project.branch`; (6) the pid-4 port message no longer points only at another version; (8) after-commit says to run git in the checkout. Not changed: (5) `node:sqlite` needs a flag on Node 22.5–22.12, so the version refusal becomes a warning there (this machine has 22.22.3); (7) `mflayout.toml` still names the Titan Time flows the rules were measured on, as the sort approved (mf1).
- Follow-ups filed: SPB-128 (screen demo targets), SPB-129 (pre-commit on 11.12), SPB-130 (screen-edit safety), SPB-131 (write guards); project rows on SPB-102.
Josh approved the evidence page (reviews/spb-112-evidence.html) 2026-11-03.

SPB-146 (2026-11-05): Titan Time keeps /next-task through the suite's next-task skill by setting `"nextTask": { "from": "jira" }`; the suite skill hands over to next-ticket. Retiring TT's own skills/next-task copy is fine once that setting is in.
