---
id: SPB-310
title: "Upgrade readiness: path length, generated files, a starter left behind"
type: story
status: in-progress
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

- [ ] The check before an upgrade warns when the project's paths get too long for the new version
- [ ] There is a way, offered and never automatic, to bring Studio Pro's generated files up to date in one commit of their own
- [ ] Session start says so when only the starter is behind
- [ ] The client-certificate warning is confirmed or removed, with its source

## Notes
