---
id: SPB-299
title: "A ticket's commit leaves out source files Studio Pro rewrote by itself"
type: bug
status: in-progress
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

- [ ] When starting the app rewrites generated source files, the ticket's commit doesn't carry them; the rewritten files are named with their count.
- [ ] A change the ticket itself made to a Java or JavaScript action is still committed, also when the same file was rewritten.
- [ ] A hands-off run neither parks because of such files nor needs a typed yes, and hand-written code is never lost.
- [ ] The same run on 11.12.6 and 11.17.0 gives the same outcome each time, on an app whose generated files are out of date.
- [ ] Tests cover it. Released.

## Notes
