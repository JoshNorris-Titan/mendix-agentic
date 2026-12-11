---
id: SPB-077
title: "Prove save-app's File › Save All on 11.12.2 with a really unsaved change"
type: task
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, studio-pro]
depends_on: [SPB-063]
requested_by: 
---

# SPB-077 — Prove save-app's File › Save All on 11.12.2 with a really unsaved change

## Context

SPB-063 (suite 2.23.1) changed `save-app.ps1` from Ctrl+S to File › Save All through UI Automation, with Ctrl+S as
the fallback. 11.12.2 is the only tested version whose connection writes stay in memory until a save (11.12.6, 11.15
and 11.17 save every write themselves), so it is where the script really runs (DataConnect, Purchasing, WebCoQuote).
The new route was only proven on 11.17, where Save All was greyed out ("nothing unsaved"). 11.12.2 and its copies are
on the laptop; studio-box has no 11.12.2.

If this isn't done, the first real 11.12.2 save by the new route happens on a project. If the menu route fails there or
Save All is greyed out, the script still falls back to Ctrl+S, so the risk is low.

## Acceptance criteria

- [x] On `tt-proof` (11.12.2; `planning\tools\open-app.ps1 -App tt-proof`, which needs no other 11.12.2 open), an
      `ped_update_document` on a microflow leaves the `.mpr` time unchanged; then `save-app.ps1 -Mpr <tt-proof .mpr>`
      prints `saved: ... by File > Save All`, the `.mpr` time moves, and `mx check` is clean. Output in Notes.
- [x] Before the save, record whether File › Save All was enabled with only the connection write unsaved. If it was, a greyed-out Save All can be trusted to mean nothing is unsaved on 11.12.2; note that so `save-app.ps1` may skip its Ctrl+S fallback there.

## Notes

- The SPB-055 note in `planning/research-notes.md` records the same check by the old Ctrl+S route.
- **2026-12-11, done on the laptop over SSH (autonomous session; Gate 1 and final approval skipped by Josh's
  pre-approval).** Evidence `planning/reviews/SPB-077-evidence/save-all-11.12.2.txt` (with the two helper scripts).
  - Criterion 1: `open-app.ps1 -App tt-proof` (port 7787 -> 7782, model service 8782). `ped_update_document` on
    `Main.ACT_Email_Remind` (`/documentation` set): `SUCCESS: Applying operations (1)`, read back changed,
    `{"mprBefore":"2026-11-19T19:52:15.678Z","mprAfter8s":"2026-11-19T19:52:15.678Z","unchanged":true}`, no
    `mprcontents` file written. `save-app.ps1`: `saved: C:\Users\Josh\Mendix\tt-proof\main\Titan Timee.mpr (studiopro
    pid 37852) at 14:00:15 by File > Save All`, exit 0, `.mpr` 13:52:15.678 (Nov 19) -> 14:00:15.617. `mx check`:
    `The app contains: 0 errors.`
  - Criterion 2: File › Save All was **greyed out** before the write, **enabled** with only the connection write
    unsaved, and greyed out again after the save. So on 11.12.2 a greyed-out Save All means nothing is unsaved, and
    `save-app.ps1` may skip its Ctrl+S fallback there. Decision (recommended option): keep the fallback (callers take
    exit 0 as a restore point, and it costs only time), and say so in its comment; research-notes updated.
  - tt-proof restored from a file backup after the session (the checkout had someone's uncommitted practice edits,
    so no git restore).
