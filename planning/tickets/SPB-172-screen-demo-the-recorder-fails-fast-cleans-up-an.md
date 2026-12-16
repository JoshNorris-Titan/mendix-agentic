---
id: SPB-172
title: screen-demo — the recorder fails fast, cleans up and says what went wrong
type: story
status: done
priority: P2
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---



# SPB-172 — screen-demo — the recorder fails fast, cleans up and says what went wrong

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. A missing widget takes about 24 s, not 8, to report NOT FOUND; re-running a name leaves old step stills and side files (found in the invoice folder) and a locked WebM loses the raw path (EBUSY); a stuck request count makes every wait run 15 s; old app errors are blamed on later steps; errors are vague; the caption side is chosen before scrolling; one bad hide selector turns off every hide; cutSignIn false drops the title card and mark() before sign-in is overridden.

## Acceptance criteria

- [x] NOT FOUND is reported within the step timeout (8 s default, within 1 s), shown by a test
- [x] A re-run of the same name removes the earlier run's step stills and side files first, shown by a test
- [x] A stuck in-flight request does not make later waits run their full limit, shown by a fixture test
- [x] App errors are attributed to the step during which they arrived, and error messages name the widget and step, shown by tests
- [x] The caption side is chosen after scrolling the target into view, and one bad hide selector is reported and skipped without disabling the others, shown by tests
- [x] cutSignIn false keeps the title card and mark() before sign-in is kept, shown by tests

## Notes

Evidence (2026-12-15; screen-demo suite 70/70 on two final runs; each new test shown to fail on a mutant):
- placeFor is the one wait; type/hover/pick NOT FOUND in under 9 s naming the step (mutant 10172 ms).
- A recording run first removes <name>-steps, raw-<name>, .vtt, .chapters.vtt, .md, .mp4, .poster.jpg, .uncut.webm and the .checks image; locked WebM saves to <name>.<time>.webm with NOT REPLACED (no test: can't hold a lock on Windows Node).
- A call unanswered for 4 s stops counting as busy (fixture btnHang): six clicks under 15 s, mutant 99 s.
- App errors name the action and the step they arrived in, e.g. (after click "btnLate", in step 2 "Look at the list").
- Off-screen target scrolled before the caption side is chosen (btnFar); each hide selector checked alone, bad one reported HIDE SKIPPED.
- cutSignIn:false keeps the title card; mark() before sign-in kept.
- Clock: recorder lag measured per recording by a 160 ms flash before sign-in (cut off) and the cut moved by it; 0.7 s hold before sign-out (cut off). Tests: first frame after cut is the full title card; flashes on the subtitle clock within 0.05 s mean; end card > 3.15 s.

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
