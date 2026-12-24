---
id: SPB-262
title: Prove each new Studio Pro release as it comes out
type: task
status: in-progress
priority: P2
epic: SPB-253
estimate: M
assignee: josh
labels: [versions]
depends_on: [SPB-258]
requested_by: 
---

# SPB-262 — Prove each new Studio Pro release as it comes out

## Context

Mendix ships a release about every month plus patches, so "the newest version" moves. Without a routine, this goal is out of
date within weeks of being met.

## Acceptance criteria

- [ ] One command lists Mendix's releases from 11.12.2 up and names those with no row in the table.
- [ ] The `now` skill mentions a missing release in one line, without slowing down or failing when offline.
- [ ] A written recipe takes a new release from install to a table row and a suite release: install, make the test app, prove, fix, release.
- [ ] The recipe has been followed once, on a real new release or by redoing 11.17.1 from nothing.
- [ ] The README, `tested-limits.md` and `planning/research-notes.md` state the supported versions and match the table.

## Notes

- Next long-term release after 11.18: 11.24, June 2027. 12.0 is due the same month and is outside this epic: file its own ticket when it is out.
- A new release is a ticket, not an automatic install.
