---
id: SPB-167
title: screen-demo audit 2 — safer, steadier, sharper videos that never get longer
type: epic
status: in-progress
priority: P1
epic: 
estimate: XL
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---


# SPB-167 — screen-demo audit 2 — safer, steadier, sharper videos that never get longer

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. Groups the fixes from that audit into shippable stories, done in one session and shipped as one mendix-agentic release.

## Acceptance criteria

- [ ] Every child story is done or cancelled with a reason
- [ ] Shipped as one mendix-agentic release with release moved and checked with git ls-remote
- [ ] The Titan Time invoice-month help video is re-recorded on dev with the new release, look only, CHECKS OK, and is no longer than the 57.9 s 2.33.0 take

## Notes
