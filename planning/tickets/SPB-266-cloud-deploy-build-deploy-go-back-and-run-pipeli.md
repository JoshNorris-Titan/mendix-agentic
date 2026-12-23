---
id: SPB-266
title: cloud-deploy — build, deploy, go back, and run pipelines
type: story
status: done
priority: P2
epic: SPB-263
estimate: L
assignee: josh
labels: []
depends_on: [SPB-265]
requested_by: 
---

# SPB-266 — cloud-deploy — build, deploy, go back, and run pipelines

## Context

Deploying is by hand in the Portal today. This lets Josh ask for a build of a commit on an environment, and get the previous package back if it goes wrong.

## Acceptance criteria

- [x] Builds a package from a named commit and deploys it: backup where required, transport, stop, start, then a check that the environment runs that build
- [x] A failed start is reported with the log lines, and the previous package can be put back
- [x] Says plainly that putting a package back doesn't undo database changes
- [x] On a free app, building is treated as deploying
- [x] Mendix pipelines are left out (was: can start one and follow it to its end; Josh, 2026-12-22, question 3 on the Project Manager page: no Mendix service lists them for a token)
- [x] Proven on a throwaway free app and, with Josh's yes, on Titan Time Development
- [x] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- Transporting a package doesn't activate it; the environment must be stopped and started.
- Pipelines can be run by token, not designed. Skip that part if Titan Time has none.
- From SPB-265: add the actions to `lib/portal-actions.mjs`; the backup before a Production deploy has to be part of the same `run`, so a failed backup stops it.

### Evidence so far (2026-12-22)

- Josh approved the Project Manager page with every recommended answer: a free test app for building, then Titan Time Development with his yes on
  the day; Claude makes the test app; no pipelines; on a failed start stop and ask; show proof before the release.
- Free test app "SPB Deploy Test" (`9a086286-3590-4c45-b59e-704709829dad`), made with the token: three real builds. The last with the check that the environment
  runs it: `planning/reviews/spb-266-evidence/free-app-build.txt`. It ran before the second review's fixes.
- The token may make changes: project created, free environment created, build started. Deploying to a licensed app isn't proven yet (Titan Time Development).
- Failed start, going back, free app rule: `plugins/mendix-agentic/test/portal-deploy.test.mjs` (22 tests) against a stand-in, not on a real app.
- Two fresh reviews: 12 findings each, all fixed. No review after the second round of fixes.
- Suite tests before merging 3.2.0: 1,423 passed, 7 skipped, 0 failed.
- Seen live: a finished package has another ID than the build it came from; Mendix's two services give different dates for one build; a free app runs a build
  about a minute after Mendix calls it finished, and v1 always calls a free environment "Stopped".
- With 3.2.0 merged in: 1,429 passed, 7 skipped, 1 failed. The failure is a clock tie in `mx-check.test.mjs`'s own setup, on main before this ticket
  (7 of 50 runs alone; 0 of 25 with the app file dated earlier); fixed here.

### Titan Time Development, and the last reviews (2026-12-23)

- With Josh's yes, 2.6.74.e4c7c767 was deployed again to Titan Time Development: copy, stop, start, check, 1 min 46 s in all, about 1 min 40 s of it offline;
  the site answers 200. `planning/reviews/spb-266-evidence/titan-time-development.txt`. It ran just before the fixes below.
- Third fresh review (5 findings, 3 medium) and a fourth of those fixes (6 findings, 1 medium): all fixed with tests. The fourth's own fixes had no review of their own.
- Not done on real Mendix, only against the stand-in: a Production backup, a failed start, going back, a lost connection.
- No longer waits for SPB-264 (only Josh's comparison of the scopes is left there): real builds and a real deploy showed the token has the rights.
- Released as suite 3.3.0 (cda8bc6b; `release` and the tag match it). Tests: suite 447 of 447 (part 2), 470 of 471 (part 1), 426 passed, 7 skipped, 2 failed (part 3); starter and tools 88 of 88.
  Two of the three failures were speed limits missed with four parts running at once, and passed alone. The third was a time limit added that day
  for reading the log; fixed, and the Portal and tools tests then passed on the released version (110 of 110). The whole suite wasn't run again after that two-line fix.
- Close-out: no new tickets, none cancelled. SPB-267 was already started.
