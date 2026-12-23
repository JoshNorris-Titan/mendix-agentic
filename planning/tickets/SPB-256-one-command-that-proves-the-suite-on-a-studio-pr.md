---
id: SPB-256
title: One command that proves the suite on a Studio Pro version
type: story
status: in-progress
priority: P2
epic: SPB-253
estimate: L
assignee: josh
labels: [versions]
depends_on: [SPB-254, SPB-255]
requested_by: 
---

# SPB-256 — One command that proves the suite on a Studio Pro version

## Context

Today each `probe-*` and `prove-*` script covers one topic and a person reads the output. With 16 versions, and a new one about
every month, that has to be one command with a pass or fail per job.

## Acceptance criteria

- [ ] One command tests a version from start to finish and leaves a list of what works, what doesn't and what can't be done.
- [ ] The list covers looking at and changing an app, who can see what, finding errors, running the app and its tests, saving, sharing work with the team and handling a clash between two people's changes, and opening two apps at once.
- [ ] A test that couldn't run is never counted as working.
- [ ] On the four trusted versions, it agrees with what we already know. Any difference is explained before a new version is tried.
- [ ] When something is broken on purpose, the test says so.
- [ ] A run that stops part way can pick up where it left off, and one part can be run alone.
- [ ] It refuses to touch a real project, and leaves the test app as it found it.

## Notes

- Reuse the existing scripts (`probe-readonly`, `probe-writes`, `probe-access-rules`, `planning/tools/prove-*`) instead of rewriting them.
- Commit, merge, convert, private value and save drive Studio Pro's windows through `uia.ps1`, so they are the likeliest to break between versions. Take a screenshot on failure.
- The hands-off ticket run is a separate, longer part. Every version gets it before hands-off is switched on for it.
- It lives in `planning/tools/`; projects don't need it.
- `planning/reviews/spb-253-prep/findings.md`, sections 1 and 2, say what to expect from each version (kind of connection, error-check form, document types). A run that disagrees is a finding.
- From SPB-255: `read-errors-pane.ps1` reads the Errors pane, the only place App Settings errors show on 11.12 to 11.14. Expect a "Crash Report" box now and then (seen on 11.12.2 with no crash in the log): `close-app.ps1` refuses while it shows, so close the box without sending it.
- **Approved 2026-12-23** (`planning/reviews/spb-256-project-manager.html`), with the recommended answers: the hands-off ticket run is its own ticket (SPB-278); the tests may use this box's mouse and keyboard any time, with the clicking parts grouped together. Built in two rounds: everyday jobs first, checked on the four proven versions, then the rarer ones.
- What the criteria above mean in detail (the ticket's first wording, less the hands-off run):
  - `prove-version.mjs <version>` opens that version's test app, runs every check below, closes it, puts the app back, and writes one result file and a suggested table row.
  - It covers: open, close, reopen and port; the tool list; reads; create, update and delete; whether writes save themselves; the error check with a real error; access rules; every microflow step kind; pages, layouts and snippets; nanoflow convert; queues and scheduled events; JSON structures and mappings; Java actions; running the app; unit tests; save; commit, push, pull and a merge conflict; side by side; and the hooks around a live session.
  - Each check says pass, fail or not possible, with the connection's own words. A check that couldn't run is never a pass.
  - On 11.12.2, 11.12.6, 11.15.0 and 11.17.0 it reproduces the table's rows. Any difference is explained and settled before a new version is tried.
  - Breaking one route on purpose makes its check fail.
  - Parts can be run alone, and a run that stops part way can carry on.
  - It refuses a real project checkout.
