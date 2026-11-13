---
id: SPB-156
title: "Build Brookfield once and run its mirror's screen tests and flows check"
type: task
status: cancelled
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [brookfield]
depends_on: []
requested_by: 
---

# SPB-156 — Build Brookfield once and run its mirror's screen tests and flows check

## Context

Split from SPB-139 (2026-11-04, Josh: move now, build later). Brookfield's app has never been built, so its mirror's screen tests (S2, 9 files) can't load (no deployment/web) and the flows check can't run. The build is refused today: mx check finds 2 errors, the Responsive navigation profile's home page and a menu item still point at the deleted MyFirstModule.Home_Web. Navigation is step 7 of Brookfield's own setup (work/setup.md), not done yet. Ready once Brookfield's navigation is set. Evidence of the refusal: planning/reviews/spb-139-evidence/proof-build-blocker.txt. Build without taking the screen: mxbuild or run-app.ps1 only when Josh isn't at the machine (run-app takes focus).

## Acceptance criteria

- [ ] Brookfield's model passes mx check (navigation set by its own setup), and the app has been built once
- [ ] The mirror's screen tests (S2) and flows check run against the build; each failure is fixed or filed as Brookfield's own work

## Notes

SPB-164 (2026-11-05): until Brookfield is built, its mirror's `npm run check` is red: the suite's older `test/S2` goldens can't load and `flows:check` fails with no build (`reviews/spb-164-evidence/bf-check.txt`); most `test/suite/` tests report NOT RUN for the same reason. SPB-175 item 3 asks whether the engine should load without a build.

Blocked 2026-11-05: Brookfield's navigation is not set. mx check (11.12.6, on a scratch copy) still reports 2 CE1613 errors for MyFirstModule.Home_Web in the Responsive profile and menu; the model is unchanged since 2026-10-27. Navigation is Brookfield's BT-108, which waits on BT-105/107/117 and BT-101 (closing Sitting A items A3, A5, A8, L1, A11, A13, A14 - Josh in Studio Pro). Evidence: planning/reviews/spb-156-evidence/readiness-check.txt. Ready again when BT-108 is done.

Cancelled 2026-11-13: the mirror is retired (SPB-265, Josh approved Gate 1 that day).
