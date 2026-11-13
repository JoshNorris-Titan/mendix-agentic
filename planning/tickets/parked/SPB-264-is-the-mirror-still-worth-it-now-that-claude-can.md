---
id: SPB-264
title: Is the mirror still worth it now that Claude can run the app and look
type: spike
status: cancelled
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [mirror, workflow]
depends_on: []
requested_by: 
---

# SPB-264 — Is the mirror still worth it now that Claude can run the app and look

## Context

Josh asked on 2026-11-13. He started using the mirror (Gate 3) because it made the styling more accurate. Since then Claude can run the app, record it and check every role, and the suite has many more skills. The mirror is used by Titan Time and WebCoQuote only (DataConnect skips it; Ameristar and Brookfield have mirrors but they have problems). It costs a lot to keep: 36 of 170 tickets and about 1 in 5 commits are mirror work, 17 mirror tickets are still open, and it goes stale after every model change. Neither mirror project lets Claude run the app yet (allowRunApp is off on both). This spike answers keep, cut back or retire, by doing the same styling change both ways on a proof copy.

## Acceptance criteria

- [ ] On tt-proof (Titan Time's proof copy), with running the app allowed there, one real past styling change and one page-layout change are each done twice: once through the mirror, once straight in the app with Claude running it and taking screenshots. For each: minutes taken, number of rounds, and how far the result was from what Josh wanted, recorded in Notes.
- [ ] Found out whether a theme style change shows in the locally running app on a page reload, without restarting it, on 11.12.2. If it does, that is the cheapest and most exact loop for styling.
- [ ] Found out whether the "which other pages did this change move" check can take its pictures from the running app instead of the mirror.
- [ ] A recommendation on a local page for Josh: keep the mirror as it is, keep it only for big redesigns, or retire it, with what each project would lose. Josh's pick is in Notes.
- [ ] Follow-up tickets filed for the pick.

## Notes

Starting picture (2026-11-13, from the repo):
- Mirror users: Titan Time (`ui/`, demos recorded in the mirror), WebCoQuote (`ui/`, demos in the mirror, styling fast lane off). DataConnect skips it. Ameristar and Brookfield have mirrors (Ameristar's sample data names roles the app lacks, SPB-167; Brookfield was never built, SPB-156).
- `allowRunApp` is on only for Ameristar. `app-run.mjs` covers 11.15; the 11.12.x projects use `autonomous/scripts/run-app.ps1`.
- No restart time for a real app is recorded anywhere in `planning/`; measure it.
- What only the mirror gives today: design rounds that never touch the model (a rejected idea costs nothing), every role shown from sample data without using one of the local run's 5 sign-in seats, and the reference pictures of every page that catch a style change spilling onto pages nobody meant to touch.

Cancelled 2026-11-13: the mirror is retired (SPB-265, Josh approved Gate 1 that day).
