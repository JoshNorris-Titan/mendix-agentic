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

- [ ] `prove-version.mjs <version>` opens that version's test app, runs every check below, closes it, puts the app back, and writes one result file and a suggested table row.
- [ ] It covers: open, close, reopen and port; the tool list; reads; create, update and delete; whether writes save themselves; the error check with a real error; access rules; every microflow step kind; pages, layouts and snippets; nanoflow convert; queues and scheduled events; JSON structures and mappings; Java actions; running the app; unit tests; save; commit, push, pull and a merge conflict; side by side; and the hooks around a live session.
- [ ] Each check says pass, fail or not possible, with the connection's own words. A check that couldn't run is never a pass.
- [ ] On 11.12.2, 11.12.6, 11.15.0 and 11.17.0 it reproduces the table's rows. Any difference is explained and settled before a new version is tried.
- [ ] Breaking one route on purpose makes its check fail.
- [ ] Parts can be run alone, and a run that stops part way can carry on.
- [ ] It refuses a real project checkout.

## Notes

- Reuse the existing scripts (`probe-readonly`, `probe-writes`, `probe-access-rules`, `planning/tools/prove-*`) instead of rewriting them.
- Commit, merge, convert, private value and save drive Studio Pro's windows through `uia.ps1`, so they are the likeliest to break between versions. Take a screenshot on failure.
- The hands-off ticket run is a separate, longer part. Every version gets it before hands-off is switched on for it.
- It lives in `planning/tools/`; projects don't need it.
- `planning/reviews/spb-253-prep/findings.md`, sections 1 and 2, say what to expect from each version (kind of connection, error-check form, document types). A run that disagrees is a finding.
- From SPB-255: `read-errors-pane.ps1` reads the Errors pane, the only place App Settings errors show on 11.12 to 11.14. Expect a "Crash Report" box now and then (seen on 11.12.2 with no crash in the log): `close-app.ps1` refuses while it shows, so close the box without sending it.
