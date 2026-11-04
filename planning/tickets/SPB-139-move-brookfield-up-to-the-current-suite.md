---
id: SPB-139
title: Move Brookfield up to the current suite
type: story
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-139 — Move Brookfield up to the current suite

## Context

Split from SPB-102 (one ticket per project). Brookfield already loads the suite from GitHub,
but at 1.1.0. Its mirror is not yet on the suite's engine, and its `CLAUDE.md` still carries
what the suite core now injects. The workspace is `C:\Users\Josh\code\JoshNorris-Titan\Brookfield`.
The proof copy is `C:\Users\Josh\Mendix\spb-126-proof\brookfield`. Facts from SPB-109, SPB-110,
SPB-111 and SPB-126 are in SPB-102's Notes. Its screen tests (S2) and flows check need the app
built once in Studio Pro (there is no `deployment/` in the checkout yet).

## Acceptance criteria

- [x] The move is proven on the proof copy (doctor and mirror tests run) before the real workspace changes (the first build is SPB-156)
- [x] The workspace records the current suite version with `upgrade-suite`, and a session started there loads it
- [x] The uncommitted `backup.autoPush: true` and `naming.rules: "starter"` lines are committed, and `conventions: "starter"` is set
- [x] `CLAUDE.md` is cut back to the project sections approved on SPB-111's evidence page
- [x] The mirror is on the suite's engine: `engine.mjs status` was run, Josh decided each of its listed files, and `upgrade` was run; its tests pass or each failure is filed as Brookfield's own work
- [x] No file in the workspace is a private copy of a suite file, and `workspace-doctor.mjs` passes

## Notes

From SPB-137 (2026-11-04): moving from 1.1.0 to 1.10.0 brings a stricter git guard (forced checkout and `restore` on a file are refused, git behind `env`/`NAME=` is checked). Make the proof copy byte-identical to the real checkout (dates included) or `css:verify` and line-ending-sensitive mirror tests fail.

2026-11-04: Gate 1 at `reviews/spb-139-gate-1.html`, waiting on approval. Found while reading: the app has still never been built (`main/deployment` holds only `sass/`). `engine.mjs status` against 1.10.0 refuses 148 files. 144 equal a past suite template version (script check against the template's git history). The other 4 (`CLAUDE.md`, `fixtures/pull-model.mjs`, `src/config.ts`, `src/mcp.ts`) are SPB-126's sorted Brookfield rows, all "drop" (take the suite's), so the upgrade is `--take-suite all` unless the proof shows something new. Brookfield's `CLAUDE.md` is identical (LF) to SPB-111's approved `brookfield-before.md`, so the real cut is `brookfield-after.md` as approved. The 11.12.2 Studio Pro open now is another app; `open-app.ps1` refuses only while another 11.12.6 is open. The real checkout carries 177 uncommitted changes of Josh's. Untracked in the workspace: `work/flows/batch1.mjs`, `batch2.mjs`. The mirror has one commit and most of its files untracked. SPB-126's sort says Brookfield is on 11.15, but it is on 11.12.6. That's harmless, since the taken files carry the 11.12 fixes.

**Gate 1 approved (Josh, 2026-11-04), all recommendations:** (1) Claude builds the proof copy and the real app with the hands-off tools; (2) the mirror goes in `git.freeRepos`; (3) `work/flows/batch1.mjs` and `batch2.mjs` go into the workspace backup.

**Build split out (Josh, 2026-11-04: "move now, build later").** The proof copy's Run was refused, "The app cannot be deployed at this time because it contains errors". mx check finds 2 errors: the Responsive navigation profile's home page and a menu item point at the deleted MyFirstModule.Home_Web, and navigation is step 7 of Brookfield's unfinished setup. The first build and screen tests are SPB-156. Criterion 1 is narrowed to the proof. run-app takes the screen while Josh is working, so the build uses mxbuild or waits for an idle machine.

**Evidence (2026-11-04)**, files in `reviews/spb-139-evidence/`. Proof copy `C:UsersJoshMendixspb-139-proofrookfield` (robocopy, dates kept; its workspace repo's `origin` removed so its backup can't push). Untouched mirror copy beside it, `mirror-before`.
1. Proof: settings (`conventions: "starter"`, `git.freeRepos: ["mirror"]`), `CLAUDE.md` = SPB-111's `brookfield-after.md`, `claude plugin install --scope project`, `upgrade.mjs` 1.10.0, `engine.mjs upgrade --take-suite all` (237 files recorded). Engine OK, tsc 0, eslint 0, doctor all clear, `settings.mjs problems` []. Tests: before 0 tests and 9 S2 files failing to load (no `deployment/web`), after 2/2 passing (`codegen-cast`, new from the suite) and the same 9 S2 files (`proof-tests-before.json`, `proof-tests-after.json`). Git guard: mirror add/commit allow; main commit/push, mirror `reset --hard`, main `checkout --` deny; workspace commit asks (`proof-git-guard.txt`). Session start names the starter house style (`proof-session-start.txt`). The build part is SPB-156 (`proof-build-blocker.txt`).
2. Real: `upgrade.mjs --check` installed 1.10.0, recorded 1.10.0, newest 1.10.0. A headless `claude -p` in the workspace: 26 `mendix-agentic:` skills, first heading `# mendix-agentic: the core`, the 11.12.6 rule from `CLAUDE.md` (`real-session-start.txt`).
3. Workspace commit `100c800`, pushed: `backup.autoPush`, `naming.rules`, `conventions: "starter"`, `git.freeRepos`, suite 1.10.0, plus `work/flows/batch1.mjs`, `batch2.mjs` (no secrets).
4. `CLAUDE.md` 190 lines to SPB-111's approved cut (`real-before/CLAUDE.md` kept).
5. `engine.mjs status`: 148 refused. 144 equal a past suite template version, and 4 are SPB-126 sort rows r44 to r47, all drop (`refusals-vs-suite-history.txt` and `.mjs`). Upgrade run, `npm install`, engine OK, tsc 0, eslint 0, tests identical to the proof (`real-mirror-checks.txt`, `real-tests-after.json`). The 9 S2 files that can't load are SPB-156. Mirror commit `039bbf5` (no remote).
6. Doctor all clear (`real-doctor.txt`). `settings.mjs problems` []. Git guard as on the proof (`real-git-guard.txt`). No tool copies: the only workspace files equal to a plugin file are the starter's scaffold outputs (`.gitattributes`, theme `main.scss`, theme `settings.json`, `TestProofHandler.java`), which are the app's own. `diff -rq` real vs proof: only `engine.json`'s install time differs (`real-vs-proof.txt`). Backups: `real-before/`, and `mirror-before` equals the pre-move mirror.

**Fresh-context review (2026-11-04)** of workspace `100c800` and mirror `039bbf5`: 6 findings, none against the safety rules. Fixed: (1) the mirror's `mendix` package was 11.15.0 before the move (copied from Ameristar), and the engine keeps a project's version, so it is pinned to 11.12.6 now (proof first: tsc 0, eslint 0, the same 2/2 tests and 9 S2 files; mirror `ed136a1`); (2) `mirror/CLAUDE.md` (engine file) says every git command asks, while `git.freeRepos` lets mirror saves through, so root `CLAUDE.md` now states the exception; (5) `work/flows/*.mjs` write the model by script, outside the restore point, so `CLAUDE.md` says never run them; (6) the stale "once set up" and the settings `_comment` naming the starter. Workspace `fa722a5`, pushed; `CLAUDE.md` 31 lines, copied to the proof; `settings.mjs problems` []. For Josh on the evidence page: (3) the mirror has no remote and the workspace backup ignores `/mirror/`, so its history is on this machine only (`mirror.remote` defaults to true); (4) the cut (as approved on SPB-111) leaves the Cloud standing rules (never deploy, read the Portal read-only, never restore production into non-production) to `release-runbook`/`check-logs`, which load on trigger, and the runbook points at a `docs/environments.md` Brookfield lacks. Left: `mirror/package.json` name `app-ui-mirror` (cosmetic).

Evidence page `reviews/spb-139-evidence.html`, waiting on Josh.

**Evidence approved (Josh, 2026-11-04):** close approved; the mirror backup is SPB-157; the Cloud rules question is SPB-158 (suite).

**Close-out (2026-11-04).** Discovered: SPB-156 (first build), SPB-157 (mirror backup), SPB-158 (Cloud rules, suite), SPB-159 (mendix package vs Studio Pro version, suite); notes for SPB-140 and SPB-102. Invalidated: none. Deferred: none. Decision records: none exist. apps.json gained brookfield-proof.
