---
id: SPB-151
title: screen-demo cuts the sign-in off the start of every recording
type: story
status: in-review
priority: P2
epic: 
estimate: S
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---


# SPB-151 — screen-demo cuts the sign-in off the start of every recording

## Context

Josh, 2026-12-11. Every screen-demo recording opens on the sign-in page (empty, then the username typed) before the part that matters. Josh: we usually don't need to show which account the demo was signed in with, so after a recording is made its start should be cut off. Measured on tt-855 (hr-client-approval-filter-dev.webm, 68s): the first ~8s are sign-in; Josh sees about 30s on others.

## Acceptance criteria

- [x] A saved recording opens where the first sign-in finished, on that sign-in's caption, with no sign-in page in it.
- [x] A later sign-in (switching people) stays in; only the uncut file is replaced (one video per demo). Gate 1 answers: both recommended (Josh, 2026-12-11).
- [x] `d.mark()` moves the start; `startDemo({ cutSignIn: false })` keeps the sign-in.
- [x] If the cut fails, the uncut video is kept and `finish()` says `NOT CUT`.
- [x] Shipped as a suite release with tests, SKILL.md and writing-a-demo.md updated.

## Notes

Gate 1: planning/reviews/spb-151-gate-1.html; Josh: "go with your recommended answers".

Cause: Playwright records from the moment the page opens, so every video starts on the sign-in page. tt-855's
hr-client-approval-filter-dev.webm (68s): sign-in is 0-8s.

Why re-encode: a stream copy (`-c copy`) only cuts on a key frame. Asked for 20s on the tt-855 video, it cut at
about 15.4s, so it would leave part of the sign-in in. A re-encode with Playwright's own ffmpeg (build 1011, VP8,
the one 1.61.1 uses; 1013 is VP9) cut the same 68s video at exactly 8s in 11.5s.

Evidence:
- Criterion 1 and 3, end to end with the real library: a stand-in app on localhost:8799 (a sign-in page that takes 4s
  to sign in, then a home page), a fake workspace, `startDemo` + `signIn` + two captions + `run()`. Cut video 6.0s; its
  frame at 0.1s is the home page with "FIRST CAPTION after sign-in" showing. Same script with `cutSignIn: false`:
  14.1s, opening blank, then the sign-in page, then home. Test recordings deleted afterwards.
- Criterion 4: test "cut: the ffmpeg Playwright installed..." (no ffmpeg: NO-FFMPEG thrown, file left as "uncut").
- `node --test plugins/mendix-agentic/test/screen-demo.test.mjs`: 14 pass, 0 fail.


Review (fresh subagent, no context): no bugs. Fixed from it: the start is noted after the sign-in's caption is
painted (it was just before); NOT CUT gives ffmpeg's own error; PLAYWRIGHT_BROWSERS_PATH=0 is followed; trim.mjs
with bad arguments prints usage, exit 2. Speed re-measured idle: tt-851 copy cut at 8s in 12.3s (78s -> 70s; 4.9 MB ->
7.2 MB); the reviewer's 48s was taken while the full test suite ran. Full suite: 817 pass, 0 fail, 6 skipped.
