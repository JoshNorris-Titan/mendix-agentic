---
id: SPB-311
title: Tests that take the screen or fail under load
type: chore
status: cancelled
priority: P3
epic: 
estimate: S
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-311 — Tests that take the screen or fail under load

## Context

convert-ui-search's tests bring windows to the front, so they need the screen to themselves; the dead-pid test in auto-push-release, screen-demo-live's timing and the starter's 60 s limit fail on a busy machine and pass alone. screen-demo's "OLD LIBRARY" note ignores version folders with a suffix.

## Acceptance criteria

- [ ] The whole suite passes three times in a row while another job runs
- [x] The tests that need the screen are named in one place and skip with a reason when it is in use
- [x] The note sees suffixed folders too

## Notes

**Parked 2026-12-29 by Josh ("drop this for now").** Criteria 2 and 3 are met and shipped in 3.7.0 (evidence: `planning/reviews/spb-311-evidence/`; the screen tests 66 of 66, three times). Criterion 1 is not met: no set of full runs on a busy machine passed three times in a row. The last set (2026-12-28) had 1988 pass and 1 fail in each of two runs, only the screen-demo line-up test, which its own comments call unreliable under load; the third run was stopped. SPB-330 (that test) stays cancelled.
**Trigger to pick up again:** the line-up test holds up a release, or Josh asks. Do SPB-330 first, then the three runs. If it fails in a release run, run it alone on a quiet machine.

**Cancelled 2026-12-29 by Josh ("can you close 311 too").** Closed with criterion 1 not met, so cancelled and not done; criteria 2 and 3 shipped in 3.7.0. The trigger above still stands: if the line-up test holds up a release, open a new ticket.
