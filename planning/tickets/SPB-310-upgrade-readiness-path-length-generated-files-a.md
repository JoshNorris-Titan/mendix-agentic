---
id: SPB-310
title: "Upgrade readiness: path length, generated files, a starter left behind"
type: story
status: done
priority: P3
epic: 
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-310 — Upgrade readiness: path length, generated files, a starter left behind

## Context

Three gaps seen while moving a copy of a real project to 11.18.0 (SPB-258, SPB-299). Also to ask Mendix: whether signing in with a client certificate is fixed on 11.17 and 11.18, which the suite warns about.

## Acceptance criteria

- [x] The check before an upgrade warns when the project's paths get too long for the new version
- [x] There is a way, offered and never automatic, to bring Studio Pro's generated files up to date in one commit of their own
- [x] Session start says so when only the starter is behind
- [x] The client-certificate warning is confirmed or removed, with its source

## Notes
- **2026-12-28: released in 3.7.0 (0996f261).** Reviewed by fresh reviewers, findings fixed. Evidence in `planning/reviews/spb-310-evidence/` unless another place is named.
  - #1: path warning for the folder and the `.mpr`, by version (`upgrade-studio-pro.test.mjs`).
  - #2: `generated-files.mjs`, offered and never automatic. Live on 11.17.0: 50 rewritten, 49 committed, 1 left and named (`gen-live-11.17.0-final.txt`). Both reviewers' probes rerun: hand edits are left, a lost comment is named.
  - #3: session start's line when only the starter is behind (`suite-version-starter.test.mjs`).
  - #4: sources in `mendix-sources.txt`; removed for 11.17 and 11.18, kept for 11.12.5 and 11.15.0.
