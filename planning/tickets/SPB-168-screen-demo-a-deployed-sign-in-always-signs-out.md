---
id: SPB-168
title: screen-demo — a deployed sign-in always signs out and a stopped run stops
type: bug
status: done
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

- [x] A sign-in that hits an app error after the credentials are sent still signs out, shown by a fixture test whose app errors after sign-in
- [x] After TOO LONG the body stops acting (no click lands after the time-out), shown by a test
- [x] Ctrl-C (SIGINT) runs teardown and sign-out before the process exits, shown by a test that sends SIGINT mid-run
- [x] A test asserts the sign-out request reached the app in each of those three cases

## Notes

Evidence (2026-12-15, 57/57 twice):
- Signed in counts from the moment credentials are sent (deployed and local): test "a deployed sign-in that hits an app error after the credentials are sent still signs out".
- "TOO LONG: the body stops acting; no click lands while the end card and sign-out run" (late click refused with STOPPED).
- "Ctrl-C: the run stops, signs out, saves..., runs the teardown, then exits 130" (fires process.emit("SIGINT"); Windows can't deliver a real SIGINT to a child). Fixed: emitted SIGINT has no signal name, so the stop never ran.
- Each test checks the fixture's request log for the sign-out.
- Can fail: mutants (signed-in after the wait, stop check off, no teardown on Ctrl-C) each fail their test.

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
