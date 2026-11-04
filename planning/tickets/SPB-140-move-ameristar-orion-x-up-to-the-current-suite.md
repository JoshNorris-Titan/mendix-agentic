---
id: SPB-140
title: Move Ameristar Orion X up to the current suite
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

# SPB-140 — Move Ameristar Orion X up to the current suite

## Context

Split from SPB-102 (one ticket per project). Ameristar Orion X already loads the suite from
GitHub, but at 1.1.0. Its mirror is not yet on the suite's engine (9 files to decide), and its
`CLAUDE.md` still carries what the suite core now injects. The workspace is
`C:\Users\Josh\Mendix\Ameristar Orion X`. The proof copy is
`C:\Users\Josh\Mendix\spb-126-proof\ameristar`. Facts from SPB-109, SPB-110, SPB-111 and SPB-126
are in SPB-102's Notes.

## Acceptance criteria

- [x] The move is proven on the proof copy (doctor and mirror tests run) before the real workspace changes
- [x] The workspace records the current suite version with `upgrade-suite`, and a session started there loads it
- [x] The uncommitted `backup.autoPush: true` and `naming.rules: "starter"` lines are committed, and `conventions: "starter"` is set
- [x] `CLAUDE.md` is cut back to the project sections approved on SPB-111's evidence page
- [x] The mirror is on the suite's engine: `engine.mjs status` was run, Josh decided each of its 9 listed files, and `upgrade` was run; its tests pass or each failure is filed as Ameristar's own work
- [x] No file in the workspace is a private copy of a suite file, and `workspace-doctor.mjs` passes

## Notes

From SPB-137 (2026-11-04): moving from 1.1.0 to 1.10.0 brings a stricter git guard (forced checkout and `restore` on a file are refused, git behind `env`/`NAME=` is checked). Make the proof copy byte-identical to the real checkout (dates included) or `css:verify` and line-ending-sensitive mirror tests fail.

From SPB-139 (2026-11-04, Brookfield): (1) check the app builds before planning on screen tests (mx check App.mpr; Brookfield's could not, SPB-156); run-app.ps1 takes the screen, so prefer an idle machine or mxbuild; (2) remove the proof copy's workspace origin so its backup can't push to the real repo; (3) engine.mjs status refusals can be checked against the template's git history (reviews/spb-139-evidence/refusals-vs-suite-history.mjs); (4) Ameristar's mirror mendix 11.15.0 matches its studioProVersion and it has a remote, so SPB-139's fixes 1 and 3 don't apply; (5) its cut drops the Cloud standing rules the same way (SPB-158); (6) if git.freeRepos lists the mirror, state the exception in root CLAUDE.md (mirror/CLAUDE.md says every git command asks).

2026-11-04: Gate 1 at `reviews/spb-140-gate-1.html`, waiting on approval. Found while reading: `engine.mjs status` against 1.10.0 refuses 147 files; 138 equal a past suite template version (SPB-139's history check, pointed at Ameristar), and the other 9 are the ticket's 9. Five (`CLAUDE.md`, `fixtures/pull-model.mjs`, `src/config.ts`, `src/mcp.ts`, `src/data/xpath.ts`) are older suite copies; four (`src/app/PageDocument.tsx`, `src/data/runtime.ts`, `src/data/store.ts`, `src/flows/runtime.ts`, uncommitted) carry the POC changes SPB-126 merged into the suite (proposed enumerations via `src/data/enumerations.ts`, page parameter mappings, fresh holders). Recommendation: `--take-suite all`. The old `runtime.ts` hard-coded `DEFAULT_ROLE = "Consultant"` (a Titan leftover); the suite takes the first non-Anonymous role (Administrator) unless `mirror.defaultRole` is set; watch the proof's tests for it. `CLAUDE.md` is identical (LF) to SPB-111's `ameristar-before.md`, so the cut is `ameristar-after.md`. The app is built (`main/deployment/web`, 2026-10-27), so S2 tests can load. The mirror holds 186 uncommitted changes (155 untracked, POC work) and has a GitHub remote. Workspace: only the uncommitted settings lines; `.env.testaccounts` is ignored. The open Studio Pro is Titan Time (11.12.2); Ameristar's lock file is stale (PID 17880 not running).

**Gate 1 approved (Josh, 2026-11-04), all recommendations:** (1) take the suite's for all 9 files (`--take-suite all`); (2) commit the mirror's unsaved POC work as it is before the upgrade and push it to the mirror's GitHub remote; (3) the mirror goes in `git.freeRepos`.

**Evidence (2026-11-04)**, files in `reviews/spb-140-evidence/`. Proof copy `C:\Users\Josh\Mendix\spb-140-proof\ameristar` (robocopy, dates kept; workspace and mirror `origin` removed), untouched mirror beside it in `mirror-before`.
1. Proof: settings, `CLAUDE.md` cut, `claude plugin install --scope project`, `upgrade.mjs` 1.1.0 to 1.10.0, `engine.mjs upgrade --take-suite all` (237 files recorded). Engine OK, tsc 0, eslint 0, doctor all clear, `settings.mjs problems` []. Tests before 591/592, after 593/594; the one failure both times is the untracked `test/poc/poc.test.ts` parameter-mapping test (SPB-160). Session start injects the core and the starter house style (`proof-session-start.txt`).
2. Real: `upgrade.mjs` recorded 1.10.0; `--check` says installed, recorded and newest are all 1.10.0 (`real-upgrade.txt`). Headless `claude -p` in the workspace: 26 `mendix-agentic:` skills, `# mendix-agentic: the core`, the Core 905 rule, the starter house style (`real-session-start.txt`).
3. Mirror POC work committed as it was, `7fca69a`, pushed to its GitHub remote (no secrets; largest file 648 KB). Workspace `b6d680c` pushed: suite 1.10.0, `backup.autoPush`, `naming.rules`, `conventions: "starter"`. Three older local commits (1d84f28, 56f7c35, 8bb927c: settings and `CLAUDE.md` only) had never been pushed and went up with it.
4. `CLAUDE.md` 191 lines to 29, SPB-111's `ameristar-after.md`, plus one changed line: the mirror bullet's stale "once set up" became "its own repo with a private GitHub copy; its `mendix` package stays on 11.15.0" (both true). Before copy in `real-before/`.
5. `engine.mjs status`: 147 refused, 138 equal a past suite template version, 9 the ticket's; Josh took the suite's for all 9 (Gate 1). Upgrade run, mirror `e8f329d` pushed. Engine OK, tsc 0, eslint 0, tests identical to the proof (`real-checks-after.txt`, `real-tests-after.json`); the one failure is SPB-160.
6. Doctor all clear, `settings.mjs problems` [] (`real-doctor.txt`). No tool copies: 13 workspace files equal a plugin file, 11 are mirror files `machinery.json` lists as project content, 2 are the starter's theme scaffold outputs (`real-no-copies.txt`). Real vs proof: only `engine.json`'s install time differs; nothing in `mirror-before` is missing from the real mirror (`real-vs-proof.txt`). Git guard as on the proof (`real-git-guard-interim.txt`).

**Fresh-context review (2026-11-04)** of workspace `b6d680c` and mirror `e8f329d`, 7 findings. (1, high) `git.freeRepos` also lets a named push to the mirror's remote through (`real-git-guard.txt`: `allow | git -C mirror push origin main`), while Gate 1 said "sending to GitHub would still ask". The suite has no commit-only switch. Interim fix: `git.freeRepos` and its `CLAUDE.md` rule removed, so every mirror git change asks (workspace `0a03374`, pushed; proof matches); Josh decides on the evidence page. (2) `CLAUDE.md` differs from the approved cut by the mirror line (item 4) and the freeRepos rule (now removed): on the evidence page. (3) "branch switch" overstated: moot with the rule removed. (4) settings `_comment` "asks before any other git change": true again. (5) mirror commit message says 9 files, `--take-suite all` replaced 147 (138 old suite copies): pushed history, recorded here. (6) the POC failure's cause is `sample.json`'s `defaultRole: "RoleA"`, a role the app lacks: added to SPB-160. (7) the cut leaves Cloud standing rules to skills that load on trigger: SPB-158.

Evidence page `reviews/spb-140-evidence.html`, waiting on Josh.

**Evidence approved (Josh, 2026-11-04), recommended answers:** (1) mirror saves and named pushes to its own remote go through: `git.freeRepos: ["mirror"]` back, with a `CLAUDE.md` rule naming the exact freed forms and the settings `_comment` updated (workspace commit after `0a03374`, pushed; `real-git-guard.txt`: mirror add/commit/`push origin main` allow, bare push asks, main denied); (2) keep the updated mirror line in `CLAUDE.md`. Close approved.

**Close-out (2026-11-04).** Discovered: SPB-160 (Ameristar's POC test and its sample-data default role); an Ameristar note added to SPB-158. Invalidated: none. Deferred: none (SPB-114 and SPB-134 stay ready). Decision records: none exist. Also: SPB-102's roll-up closed with this, the epic's "all four projects" criterion ticked, and the personal `mendix-microflow-format` and `ticket-change-summary` retired to `~/.claude/skills-retired/`.
