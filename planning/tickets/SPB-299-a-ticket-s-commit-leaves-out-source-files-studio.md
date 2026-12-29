---
id: SPB-299
title: "A ticket's commit leaves out source files Studio Pro rewrote by itself"
type: bug
status: done
priority: P1
epic: 
estimate: 
assignee: josh
labels: [autonomous, commit]
depends_on: []
requested_by: 
---

# SPB-299 — A ticket's commit leaves out source files Studio Pro rewrote by itself

## Context

Found in SPB-278's hands-off runs on 11.17.0 (2026-12-24). The first start of an app on a Studio Pro version can rewrite generated Marketplace source (50 files under javascriptsource/ and javasource/ on the test app). commit.mjs commits the whole checkout and a hands-off run may not restore files, so the ticket's commit carries them (4 of 5 runs: 53 files, 3 of them the ticket's) or the run parks (1 of 5). What happens depends on what the session decides. The per-run accounts are in planning/reviews/spb-278-evidence/review-3/five-runs-11.17.0/.

## Acceptance criteria

- [x] When starting the app rewrites generated source files, the ticket's commit doesn't carry them; the rewritten files are named with their count (in a hands-off run; the cases left are SPB-314).
- [x] A change the ticket itself made to a Java or JavaScript action is still committed, also when the same file was rewritten.
- [x] A hands-off run neither parks because of such files nor needs a typed yes, and hand-written code is never lost.
- [x] The same run on 11.12.6 and 11.17.0 gives the same outcome each time, on an app whose generated files are out of date.
- [x] Tests cover it. Released.

## Notes

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. In a hands-off run 50 of 50 rewritten files stayed out of the commit on all 16 versions, and set-aside names them with their count ('SET ASIDE 47 ...'). planning/reviews/version-runs/<version>-hands-off.md, planning/reviews/spb-299-evidence/review-2/live-11.17.0-connection-pass.log **Not shown:** Still carried, with a note: in an app with its whole model in one file, after a start nobody recorded (by hand, or killed), and in sessions Josh drives himself (CHANGELOG.md 3.6.0).
  2. Live on both versions: HideProgress.js and Wait.js, rewritten and changed by the ticket, and an action changed in the model were committed whole while 47 others were left out. planning/reviews/spb-299-evidence/review-2/live-11.12.6-window-pass.log, live-11.17.0-connection-pass.log
  3. All 16 hands-off runs ended by themselves with a push, not parked. Hand-written code outside the marks that a start dropped is named, and a copy is kept. planning/reviews/version-runs/<version>-hands-off.md, plugins/mendix-agentic/test/set-aside.test.mjs
  4. With out-of-date files: 11.12.6 and 11.17.0 passed on 05c5811 and again on cc3e2b96, the same outcome each time, 50 left out. planning/reviews/spb-299-evidence/review-2/hands-off-<v>/, planning/reviews/version-runs/11.12.6- and 11.17.0-hands-off.md
  5. set-aside.test.mjs covers it and passes in the release's run (1831 pass, 0 fail). Tags mendix-agentic--v3.6.0 and remote branch release both at a6cee84f (git ls-remote).
- What the work showed to be wrong above:
  - Context: 'The first start of an app on a Studio Pro version can rewrite generated ... source'. It is the first start each time Studio Pro is opened, and only files that are out of date (CHANGELOG.md 3.6.0, spb-299-evidence/when*.log).
