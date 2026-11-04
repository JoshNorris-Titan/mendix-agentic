---
id: SPB-140
title: Move Ameristar Orion X up to the current suite
type: story
status: in-progress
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

- [ ] The move is proven on the proof copy (doctor and mirror tests run) before the real workspace changes
- [ ] The workspace records the current suite version with `upgrade-suite`, and a session started there loads it
- [ ] The uncommitted `backup.autoPush: true` and `naming.rules: "starter"` lines are committed, and `conventions: "starter"` is set
- [ ] `CLAUDE.md` is cut back to the project sections approved on SPB-111's evidence page
- [ ] The mirror is on the suite's engine: `engine.mjs status` was run, Josh decided each of its 9 listed files, and `upgrade` was run; its tests pass or each failure is filed as Ameristar's own work
- [ ] No file in the workspace is a private copy of a suite file, and `workspace-doctor.mjs` passes

## Notes

From SPB-137 (2026-11-04): moving from 1.1.0 to 1.10.0 brings a stricter git guard (forced checkout and `restore` on a file are refused, git behind `env`/`NAME=` is checked). Make the proof copy byte-identical to the real checkout (dates included) or `css:verify` and line-ending-sensitive mirror tests fail.

From SPB-139 (2026-11-04, Brookfield): (1) check the app builds before planning on screen tests (mx check App.mpr; Brookfield's could not, SPB-156); run-app.ps1 takes the screen, so prefer an idle machine or mxbuild; (2) remove the proof copy's workspace origin so its backup can't push to the real repo; (3) engine.mjs status refusals can be checked against the template's git history (reviews/spb-139-evidence/refusals-vs-suite-history.mjs); (4) Ameristar's mirror mendix 11.15.0 matches its studioProVersion and it has a remote, so SPB-139's fixes 1 and 3 don't apply; (5) its cut drops the Cloud standing rules the same way (SPB-158); (6) if git.freeRepos lists the mirror, state the exception in root CLAUDE.md (mirror/CLAUDE.md says every git command asks).

2026-11-04: Gate 1 at `reviews/spb-140-gate-1.html`, waiting on approval. Found while reading: `engine.mjs status` against 1.10.0 refuses 147 files; 138 equal a past suite template version (SPB-139's history check, pointed at Ameristar), and the other 9 are the ticket's 9. Five (`CLAUDE.md`, `fixtures/pull-model.mjs`, `src/config.ts`, `src/mcp.ts`, `src/data/xpath.ts`) are older suite copies; four (`src/app/PageDocument.tsx`, `src/data/runtime.ts`, `src/data/store.ts`, `src/flows/runtime.ts`, uncommitted) carry the POC changes SPB-126 merged into the suite (proposed enumerations via `src/data/enumerations.ts`, page parameter mappings, fresh holders). Recommendation: `--take-suite all`. The old `runtime.ts` hard-coded `DEFAULT_ROLE = "Consultant"` (a Titan leftover); the suite takes the first non-Anonymous role (Administrator) unless `mirror.defaultRole` is set; watch the proof's tests for it. `CLAUDE.md` is identical (LF) to SPB-111's `ameristar-before.md`, so the cut is `ameristar-after.md`. The app is built (`main/deployment/web`, 2026-10-27), so S2 tests can load. The mirror holds 186 uncommitted changes (155 untracked, POC work) and has a GitHub remote. Workspace: only the uncommitted settings lines; `.env.testaccounts` is ignored. The open Studio Pro is Titan Time (11.12.2); Ameristar's lock file is stale (PID 17880 not running).

**Gate 1 approved (Josh, 2026-11-04), all recommendations:** (1) take the suite's for all 9 files (`--take-suite all`); (2) commit the mirror's unsaved POC work as it is before the upgrade and push it to the mirror's GitHub remote; (3) the mirror goes in `git.freeRepos`.
