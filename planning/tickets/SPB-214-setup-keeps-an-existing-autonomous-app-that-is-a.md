---
id: SPB-214
title: Setup keeps an existing autonomous.app that is a Windows device name
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-214 — Setup keeps an existing autonomous.app that is a Windows device name

## Context

From the 2.36.0 release-notes review (2026-12-18). setup-ids.mjs:296-299 takes a kept autonomous.app as it is, with no isAppName check; only --app is refused and only the --off record is ignored. pickIds with prev {app:'CON'} returns 'CON' with no warning. The launchers and the token reader refuse it later, so a project with such an id finds out only at launch.

## Acceptance criteria

- [ ] setup.mjs warns about (or refuses, naming --app) a kept autonomous.app that is a device name, with a test
- [ ] The 2.36.0-era changelog wording is updated in the next release's notes
- [ ] 

## Notes
