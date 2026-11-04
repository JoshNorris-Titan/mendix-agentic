---
id: SPB-139
title: Move Brookfield up to the current suite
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

# SPB-139 — Move Brookfield up to the current suite

## Context

Split from SPB-102 (one ticket per project). Brookfield already loads the suite from GitHub,
but at 1.1.0. Its mirror is not yet on the suite's engine, and its `CLAUDE.md` still carries
what the suite core now injects. The workspace is `C:\Users\Josh\code\JoshNorris-Titan\Brookfield`.
The proof copy is `C:\Users\Josh\Mendix\spb-126-proof\brookfield`. Facts from SPB-109, SPB-110,
SPB-111 and SPB-126 are in SPB-102's Notes. Its screen tests (S2) and flows check need the app
built once in Studio Pro (there is no `deployment/` in the checkout yet).

## Acceptance criteria

- [ ] The app has been built once in Studio Pro, and the move is proven on the proof copy (doctor and mirror tests run) before the real workspace changes
- [ ] The workspace records the current suite version with `upgrade-suite`, and a session started there loads it
- [ ] The uncommitted `backup.autoPush: true` and `naming.rules: "starter"` lines are committed, and `conventions: "starter"` is set
- [ ] `CLAUDE.md` is cut back to the project sections approved on SPB-111's evidence page
- [ ] The mirror is on the suite's engine: `engine.mjs status` was run, Josh decided each of its listed files, and `upgrade` was run; its tests pass or each failure is filed as Brookfield's own work
- [ ] No file in the workspace is a private copy of a suite file, and `workspace-doctor.mjs` passes

## Notes

From SPB-137 (2026-11-04): moving from 1.1.0 to 1.10.0 brings a stricter git guard (forced checkout and `restore` on a file are refused, git behind `env`/`NAME=` is checked). Make the proof copy byte-identical to the real checkout (dates included) or `css:verify` and line-ending-sensitive mirror tests fail.
