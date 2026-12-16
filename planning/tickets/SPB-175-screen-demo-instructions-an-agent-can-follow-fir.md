---
id: SPB-175
title: screen-demo — instructions an agent can follow first time
type: chore
status: in-progress
priority: P2
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---


# SPB-175 — screen-demo — instructions an agent can follow first time

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. The tutorial example clicks Submit on dev; there is no before/after recipe or gate for recording the before; examples lack the import line; no help for NO-PASSWORD; the look-only word list is cut short; no per-action time cost so the 60 s budget is found by trial; the contact-sheet description is wrong; probe guidance is thin; the README still calls screen-demo proof-only; deployment-summary's folder name is not kebab-case, says re-encoding is impossible and its example spec names .webm; review pages drop the .vtt; the CHANGELOG says the release video is linked; the settings reader misses the deployed sign-in fields.

## Acceptance criteria

- [ ] Every example in SKILL.md and writing-a-demo.md runs as written, shown by a test that extracts and syntax-checks them, and none saves on dev
- [ ] writing-a-demo.md has a before/after recipe, NO-PASSWORD help, the full look-only list, a per-action time-cost table and fuller probe guidance
- [ ] README and deployment-summary are corrected: proof-only wording, kebab-case folder, re-encoding, example spec names .mp4 (replaces SPB-166 third criterion)
- [ ] Review pages carry the .vtt next to each video and the settings reader reads the deployed sign-in fields, shown by tests
- [ ] The plugin's tests pass

## Notes
