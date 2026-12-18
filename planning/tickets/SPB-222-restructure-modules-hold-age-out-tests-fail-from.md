---
id: SPB-222
title: "restructure-modules' hold age-out tests fail from 2026-12-18 on"
type: bug
status: in-review
priority: P1
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-222 — restructure-modules' hold age-out tests fail from 2026-12-18 on

## Context

Found in wave 3 (2026-12-18). Two ageOutHolds tests in plugins/mendix-agentic/test/restructure-modules.test.mjs ('the temp folder's holds ... go after 30 days' and 'an odd entry ... doesn't stop the sweep') fail every time, even alone. holdScenario fixed 'now' at 2026-12-18T12:00Z; the temp-folder sweep skips a hold whose newest file changed within BUSY_MS of 'now', and the files the test writes carry the real time, so once the real clock passed 11:00Z on 2026-12-18 they looked busy and were kept. The code is right; the test's clock is not.

## Acceptance criteria

- [x] holdScenario's now is relative to the real clock, so the files the test writes are older than the busy window
- [x] restructure-modules.test.mjs passes in full
- [ ] 

## Notes
- 2026-12-18: holdScenario's `now` is `Date.now() + 2 * BUSY_MS` with a comment why. `node --test plugins/mendix-agentic/test/restructure-modules.test.mjs`: 23 tests, 23 pass, 0 fail. Test-only; ships with 2.37.0.
