---
id: SPB-168
title: screen-demo — a deployed sign-in always signs out and a stopped run stops
type: bug
status: in-progress
priority: P1
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---


# SPB-168 — screen-demo — a deployed sign-in always signs out and a stopped run stops

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. A deployed sign-in that hits an app error leaves the session signed in (signedIn is set after settle throws); a TOO LONG time-out or Ctrl-C lets the body keep clicking while the end card runs, and Ctrl-C skips teardown and sign-out. Each leak holds one of the app's limited sign-in seats.

## Acceptance criteria

- [ ] A sign-in that hits an app error after the credentials are sent still signs out, shown by a fixture test whose app errors after sign-in
- [ ] After TOO LONG the body stops acting (no click lands after the time-out), shown by a test
- [ ] Ctrl-C (SIGINT) runs teardown and sign-out before the process exits, shown by a test that sends SIGINT mid-run
- [ ] A test asserts the sign-out request reached the app in each of those three cases

## Notes
