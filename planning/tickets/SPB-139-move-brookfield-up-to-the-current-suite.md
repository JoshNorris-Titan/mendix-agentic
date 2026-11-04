---
id: SPB-139
title: Move Brookfield up to the current suite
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

2026-11-04: Gate 1 at `reviews/spb-139-gate-1.html`, waiting on approval. Found while reading: the app has still never been built (`main/deployment` holds only `sass/`). `engine.mjs status` against 1.10.0 refuses 148 files. 144 equal a past suite template version (script check against the template's git history). The other 4 (`CLAUDE.md`, `fixtures/pull-model.mjs`, `src/config.ts`, `src/mcp.ts`) are SPB-126's sorted Brookfield rows, all "drop" (take the suite's), so the upgrade is `--take-suite all` unless the proof shows something new. Brookfield's `CLAUDE.md` is identical (LF) to SPB-111's approved `brookfield-before.md`, so the real cut is `brookfield-after.md` as approved. The 11.12.2 Studio Pro open now is another app; `open-app.ps1` refuses only while another 11.12.6 is open. The real checkout carries 177 uncommitted changes of Josh's. Untracked in the workspace: `work/flows/batch1.mjs`, `batch2.mjs`. The mirror has one commit and most of its files untracked. SPB-126's sort says Brookfield is on 11.15, but it is on 11.12.6. That's harmless, since the taken files carry the 11.12 fixes.
