---
id: SPB-277
title: Delete the readable MENDIX_PAT setting once every project is on 3.1.0
type: chore
status: backlog
priority: P2
epic: SPB-263
estimate: S
assignee: josh
labels: []
depends_on: [SPB-265]
requested_by: 
---

# SPB-277 — Delete the readable MENDIX_PAT setting once every project is on 3.1.0

## Context

Josh approved this on 2026-12-22. The Windows setting MENDIX_PAT holds the general token as readable text. Suites before 3.1.0 read it, so it stays until every project on the machine has updated. Trigger: the last project on a machine reaches 3.1.0. studio-box-2 has the encrypted copy; the other machines still need token store.

## Acceptance criteria

- [ ] Every project on the machine is on suite 3.1.0 or later (studio-box-2, then each other machine Josh uses for Mendix)
- [ ] The token is stored encrypted there (`portal-access`, `token status`)
- [ ] `token tidy --setting` has deleted the Windows setting, and `check-logs` still reads a log afterwards

## Notes
