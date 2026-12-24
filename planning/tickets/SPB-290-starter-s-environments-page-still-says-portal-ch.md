---
id: SPB-290
title: "Starter's environments page still says Portal changes are always Josh's"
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

# SPB-290 — Starter's environments page still says Portal changes are always Josh's

## Context

environments.md in the starter predates the Portal skills. It should point to cloud-environment, cloud-deploy and portal-project.

## Acceptance criteria

- [x] The starter's environments page points to cloud-environment, cloud-deploy and portal-project, and says what needs Josh's typed yes

## Notes

- Evidence: `plugins/mendix-starter/test/portal-changes-docs.test.mjs`. When backups are released its line on restoring needs an update.
- Released in 3.5.0 (starter 3.1.1).
