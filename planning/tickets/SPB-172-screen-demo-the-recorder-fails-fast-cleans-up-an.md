---
id: SPB-172
title: screen-demo — the recorder fails fast, cleans up and says what went wrong
type: story
status: in-progress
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

- [ ] NOT FOUND is reported within the step timeout (8 s default, within 1 s), shown by a test
- [ ] A re-run of the same name removes the earlier run's step stills and side files first, shown by a test
- [ ] A stuck in-flight request does not make later waits run their full limit, shown by a fixture test
- [ ] App errors are attributed to the step during which they arrived, and error messages name the widget and step, shown by tests
- [ ] The caption side is chosen after scrolling the target into view, and one bad hide selector is reported and skipped without disabling the others, shown by tests
- [ ] cutSignIn false keeps the title card and mark() before sign-in is kept, shown by tests

## Notes
