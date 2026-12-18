---
id: SPB-214
title: Setup keeps an existing autonomous.app that is a Windows device name
type: bug
status: done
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

- [x] setup.mjs warns about (or refuses, naming --app) a kept autonomous.app that is a device name, with a test
- [x] The 2.36.0-era changelog wording is updated in the next release's notes

## Notes
- 2026-12-18: 2.37.0's "What a project must do" names 2.36.0's two superseded phrases ("a re-run without --app keeps the old id", "a kept autonomous.app isn't re-checked"); a no-context notes review found the refusal, the non-string case, the --app way out and "nothing in the workspace was changed" true of the code. Shipped at bf656f4.
- 2026-12-18 (wave 3): merged 39a5ee9 (b436697, review fix e85c99b). Setup **refuses** (writes nothing in the workspace, names `--app <id>`) a kept autonomous.app that is a Windows device name (any case, with an extension or trailing dot/space), a path, or not a string (7, true, {}, a list: was a TypeError). Tests in setup-ids.test.mjs. Reviewer's probe re-run on the fixed branch: every bad id refused, `--app fixN` gets past and keeps ports and other keys (`scratchpad/review-c/probe-ids.mjs`). Changelog correction to 2.36.0's notes goes in 2.37.0.
