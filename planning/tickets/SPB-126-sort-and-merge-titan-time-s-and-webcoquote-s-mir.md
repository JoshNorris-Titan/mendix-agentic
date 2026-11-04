---
id: SPB-126
title: "Sort and merge Titan Time's and WebCoQuote's mirror engine changes into the suite"
type: story
status: done
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-110]
requested_by: 
---

# SPB-126 — Sort and merge Titan Time's and WebCoQuote's mirror engine changes into the suite

## Context

Moved out of SPB-110 at its Gate 1 (Josh, 2026-11-03). About 70 engine files differ in Titan Time's ui/ and 160 in WebCoQuote's ui/ (by a plain diff; against the 1.6.0 engine list, 44 and 143, see Notes) from the suite's mirror engine, in both directions (the template has fixes the projects lack, e.g. the Ameristar list-replace fallback in translator/port/port.ts; the projects have changes the template lacks). Each file needs a call on a sort page Josh approves before anything merges: into the suite, the project's override, or dropped. Until then neither project can switch to the managed engine (SPB-110).

## Acceptance criteria

- [x] Every engine file that differs in Titan Time's and WebCoQuote's mirrors (`engine.mjs status`) is on a local page, each sorted as into the suite, the project's own (moved to its overrides or own files), or dropped for the suite's, with a reason; Josh approves the page before anything merges
- [x] The approved changes are in the suite's `mirror/template`, released as a suite version, with the template's own checks green on a proof copy
- [x] On proof copies of both mirrors, `engine.mjs upgrade` runs with no refusal left, and each mirror's checks are green

## Notes

Numbers against the 1.6.0 engine (`engine.mjs status`, read-only, 2026-11-03): Titan Time `ui/` 44 differ and 4
missing; WebCoQuote `ui/` 143 differ and 5 missing. Ameristar (9) and Brookfield (4) differ too, mostly where
the template is newer, but Ameristar has its own engine changes (proposed enumerations in `src/data/runtime.ts`,
`store.ts`, `src/flows/runtime.ts`; page parameters and fresh holders in `runtime.ts` and `PageDocument.tsx`).
Those two are decided in their own moves (SPB-102), but the same sort page can carry them.

**Gate 1 (2026-11-03):** `reviews/spb-126-gate-1.html`. `engine.mjs status` against suite 1.8.1, read-only: Titan Time `ui/` 44 differ, 4 to add; WebCoQuote `ui/` 143 differ, 5 to add (same as 1.6.0). Both keep their own `mendix` package (11.12.2, 11.12.0; the suite engine is built on 11.15.0). Waiting for approval; questions: Ameristar/Brookfield on the same page, fresh proof copies.

**Gate 1 approved 2026-11-03** (`reviews/spb-126-gate-1.html`), all recommendations: Ameristar and Brookfield rows go on the same sort page and in this release; proofs run on fresh copies taken now, in their own folder.

**The sort, method (2026-11-03).** `engine.mjs status` against 1.8.1: tt 44, wq 143, am 11, bf 6 differ (204 rows, 146 distinct files). Each row checked against the project's own starting point (tt `b59a2b5`, last commit before the 2026-10-22 extraction; wq `a8db79c`, scaffolded from Titan Time 2026-10-09; am `103d796`, generated from the template) and against every blob in the template's git history. 46 rows are plainly the suite's newer file (the project never changed it, or it equals an older template version): tt 36, wq 2, am 6, bf 2. The other 158 (tt 8, wq 141, am 5, bf 4) go to five read-only agents by area; none of wq's match any Titan Time version, so they are WebCoQuote's own (many are its confidentiality scrub of Titan names in comments).

**Sort page (2026-11-03/04):** `reviews/spb-126-sort.html`, built by `reviews/spb-126-sort/build.mjs` from `agent-rows.json` (189 rows from the five agents, brief in `BRIEF.md`), `extra-rows.json` (16 rows: files only WebCoQuote has that the merges need) and `suite-newer.tsv` (46). 251 rows: 154 suite, 15 project, 82 take the suite's; 57 marked for Josh's look. Four questions: Titan names in the suite (they reach WebCoQuote through the locked copy; `DEFAULT_ROLE = "Consultant"` is in code), one engine for 11.12 (tt, wq) and 11.15 (am, bf), WebCoQuote's new abilities here or own ticket, and the switches projects need here or own ticket. Agents' cross-cutting finds: wq's comment scrub is garbled in places (rewrite fresh); tt and wq made the same combo-box message and reference-validation fixes; wq and am both added `fixtures/data/enumerations.proposed.json`; suite `ped_check_errors` uses the 11.15 shape, wq needs 11.12's; wq's 4 sidecars carry `webcoquote-mirror/raw-sidecar@1`; wq's `mirror.config.json` values map into `mendix-project.json` by hand; tt's working tree imports old chunk names (suite wins). Waiting for Josh's approval.

**Sort approved 2026-11-04**, no calls changed, all recommendations: (1) the suite neutral everywhere, comments included, written fresh; (2) one engine for 11.12 and 11.15 with a version switch where they differ, proven on copies of all four; (3) WebCoQuote's new abilities taken here; (4) the switches projects need added here. The estimate is now well past L; the merge runs in passes by area.

**Evidence (2026-11-04, suite 1.9.0).** Page: `reviews/spb-126-evidence.html`; outputs in `reviews/spb-126-evidence/`.
1. Sort: `reviews/spb-126-sort.html`, 251 rows, approved 2026-11-04 (all recommendations, no call changed).
2. Merge: five agents by area (brief `reviews/spb-126-sort/MERGE-BRIEF.md`), then lead fixes from the proofs and the review. Suite 1.9.0 + CHANGELOG; `node --test plugins/mendix-agentic/test/*.test.mjs` 192/192 (`suite-tests.txt`, new seedIfMissing test). New engine parts: `src/model/mendix-version.ts` (versionAtLeast, MIRROR_SETTINGS), settings `mirror.{defaultRole,plannedRoles,corpusFolders,stylingFastLane,remote}` (also in `lib/settings.mjs` and the README), project files `src/components/app/`, `src/layouts/app/{index,layouts,snippets}`, `src/pages/app-lists.ts`, `test/app-projects.ts`, `fixtures/data/*.proposed.json`, all `seedIfMissing` in `machinery.json`. Engine's own tests on copies: WebCoQuote S2 580/580 (11.12); Ameristar 593/594 (11.15; the one failure is its own `test/poc` page-parameter test, also failing on the untouched copy: the button's gate allows Operations, the test signs in as RoleA).
3. Proof copies `C:\Users\Josh\Mendix\spb-126-proof\{titan-time,webcoquote,ameristar,brookfield}` (workspace settings, checkout and mirror copied 2026-11-04; untouched `ui-before`/`mirror-before` beside them). `upgrade --dry-run` refuses nothing on any (`upgrade-refusals.txt`); every file refused at first install had a sort row or equalled a template version (script check). Per copy (`checks-*.txt`): engine OK 1.9.0, tsc 0, lint 0; flows SAME (tt 251, wq 96, am 101; bf can't run: never built, no `deployment/`). Tests by name against the untouched copy (`tests-*-before-vs-after.txt`): wq 0 new (55 → 54 failing); tt 8 new (164 → 168 failing, 3012 → 3055 passing): TT-742/814/815/817 "before" proofs assert the older model (flows regenerated from the newer build) and 4 ProgressBar goldens in a file that failed to load before; am same 1; bf S2 can't load (no build). Project moves: `reviews/spb-126-sort/moves-titan-time.md`, `moves-webcoquote.md` (brief `MOVE-BRIEF.md`). Criterion 3 says "green"; the projects' own suites were red before — question 1 on the evidence page.

Engine bugs the proofs found and fixed: content files never reached existing mirrors (`seedIfMissing`); app test groups dropped (`test/app-projects.ts`); Anonymous listed twice when a model has that role; `mendix-internal/*` pre-bundled by Vite's optimizer into a second chunk copy (Gallery filter "not a valid attribute id", 11.12.2; `optimizeDeps.exclude`); app page lists locked in engine files (`src/pages/app-lists.ts`); missing-widget stand-in lacked the widget's named export; layout Main placeholder widgets carried `l.` ids (D's fix) so gates apply — Titan Time's `sample.json` `pages["Core.Login"].defaultRole = "Anonymous"`.

Cold review 1 (fresh agent, `git diff 40cb6f3 -- plugins/`, level high): 10 findings. Fixed: planned "Anonymous" widened guest gates (filtered); MIRROR_SETTINGS stale outside vite (lazy getters; loadConfig sets the global copy); light.ts loadConfig could throw and cached across apps (fallback, per-version cache); mirrorViteBase built twice; system-texts/localization lookups now optional for the dev server; stand-in named export can't clash or be a reserved word; `pull-model --out` with no folder exits 2; dead branch in stale.ts. Taken back: making `?user=` exact (both projects' S4/signin tests expect it loose; documented). Not changed: the duplicated optional `import.meta.glob` reader (tidy-up).

Cold review 2 (fresh agent, `git diff fb36093 -- plugins/`, the fixes, level high): 10 findings. Fixed: light.ts swallowed every config error into the 11.15 renames (now only a missing project file falls back) and re-read the config per key (cached per workspace); loadConfig only set the Node settings once, so a second app kept the first's (now the last loaded wins, built with `browserSettings`, keeping vite's widget versions for the same app); `?user=` could pick a case-variant account (exact match first); the stand-in's named export is now an alias (`export { Missing as <name> }`), so no name or reserved word can break it; browser `MIRROR_SETTINGS` built new objects per read (define read once); the 1.9.0 changelog now covers these. Kept: the attribute-id and sorting chunk lookups still stop the dev server when a release moves them (every grid, gallery and filter needs them; noted in vite.config.ts).

Criterion 3 (2026-11-04, `reviews/spb-126-evidence.html`, Josh: "Approved, go with the recommendations"): on 1.9.0 all four proof copies report engine OK, tsc 0, lint 0, and `upgrade --dry-run` refuses nothing (`reviews/spb-126-evidence/upgrade-refusals.txt`, `checks-*.txt`). Flows check SAME on Titan Time (251), WebCoQuote (96), Ameristar (101). Tests by name against untouched copies: WebCoQuote 55 -> 54 failing, 0 new; Ameristar the same 1 failing (593/594); Titan Time 164 -> 168 failing, 8 new, all project-side (4 TT-742/814/815/817 "before" proofs on the older model, 4 ProgressBar goldens in a file that could not load before). Josh accepted "the same as before or better" as green for this criterion. Brookfield's screen tests and flows check can't run (its app was never built); noted on SPB-102. Suite tests 192/192 (`suite-tests.txt`).
