---
id: SPB-291
title: "One shared reader for the environment register's table"
type: chore
status: in-progress
priority: P3
epic: SPB-263
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-291 — One shared reader for the environment register's table

## Context

cloud-environment and the release runbook each read the table in docs environment-register. One reader keeps them from drifting apart.

## Acceptance criteria

- [x] cloud-environment and the release runbook read the register through one reader, and a test stops a second one

## Notes

- Evidence: `lib/environment-register.mjs`, `test/environment-register.test.mjs`. Where the two differed the stricter way was taken.
- Released in 3.5.0 (starter 3.1.1).
