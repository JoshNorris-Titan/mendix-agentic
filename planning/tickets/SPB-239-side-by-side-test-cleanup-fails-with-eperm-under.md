---
id: SPB-239
title: side-by-side test cleanup fails with EPERM under load
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [tests]
depends_on: []
requested_by: 
---

# SPB-239 — side-by-side test cleanup fails with EPERM under load

## Context

side-by-side.test.mjs test 'the port guard puts the port back' removes %TEMP%\mx-guard-* with rmSync, which fails with EPERM when the machine is busy (a file still held open). Seen in SPB-236's load run r2-load3. The cleanup should retry or tolerate a held file rather than fail the test.

## Acceptance criteria

- [ ] 

## Notes
