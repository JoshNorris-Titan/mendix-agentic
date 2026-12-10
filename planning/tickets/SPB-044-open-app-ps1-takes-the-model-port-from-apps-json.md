---
id: SPB-044
title: open-app.ps1 takes the model port from apps.json, not the project file
type: chore
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [tooling]
depends_on: []
requested_by: 
---

# SPB-044 — open-app.ps1 takes the model port from apps.json, not the project file

## Context

Found in SPB-031 (2026-11-17). Brookfield's .claude/mendix-project.json got autonomous.modelPort 8795, but open-app.ps1 opened it with no model service because planning/tools/apps.json had no modelPort for brookfield. Fixed by hand in apps.json. Any project whose autonomous section changes can drift the same way. Option: have open-app.ps1 read modelPort and studioProArgs from the project's mendix-project.json when the app maps to a real workspace, keeping apps.json values for proof copies.

Also (SPB-031 review): open-app.ps1 writes the model-service token to %LOCALAPPDATA%spb-box<app>.model-token, while the suite's skills/autonomous/scripts/model.mjs reads %LOCALAPPDATA%mendix-agentic<autonomous.app>.model-token. With Brookfield opened through open-app.ps1, a hands-off run there finds no token or a stale one and every model call is refused. Brookfield is the first real project where both launchers start the model service on the same port.

## Acceptance criteria

- [x] planning/tools/open-app.ps1 writes the model-service token where the suite's model.mjs reads it (`%LOCALAPPDATA%\mendix-agentic\<app>.model-token`; model.mjs exports `tokenFileFor(app)`)
- [x] open-app.ps1 takes modelPort and studioProArgs from the project's mendix-project.json when the app maps to a real workspace, keeping apps.json values for proof copies
- [x] An empty or non-object project file throws; a failed start or timeout cleans the token up
- [x] Tests: planning/tools/open-app.test.mjs; diff reviewed by a fresh no-context subagent

## Notes

2026-12-10 (autonomous session wave 1):
- Code: be3154f, 417dc26, da76910 (planning/tools/open-app.ps1, open-app.test.mjs, apps.json; suite model.mjs `tokenFileFor`).
- Tests: open-app.test.mjs 12/12; plugin tests in planning/reviews/spb-044-evidence/plugin-tests-review-fixes.txt.
- Reviews: two no-context rounds; the second found no blocking bugs.
- Follow-up filed: the suite's probe-json-structures.mjs:58 and planning prove-*/copy-client still read the old spb-box token path.
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
- Follow-ups: SPB-090, SPB-091.
