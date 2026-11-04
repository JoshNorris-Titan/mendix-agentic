---
id: SPB-140
title: Move Ameristar Orion X up to the current suite
type: story
status: ready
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
