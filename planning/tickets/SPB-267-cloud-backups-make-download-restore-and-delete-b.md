---
id: SPB-267
title: cloud-backups — make, download, restore and delete backups
type: story
status: in-progress
priority: P2
epic: SPB-263
estimate: M
assignee: josh
labels: []
depends_on: [SPB-265]
requested_by: 
---

# SPB-267 — cloud-backups — make, download, restore and delete backups

## Context

cloud-deploy's backup step and any recovery need this. Restoring and emptying an environment replace its data, so they carry the most risk in the epic.

## Acceptance criteria

- [ ] Lists, makes, downloads and deletes backups, and waits for the long-running ones
- [ ] Restore and emptying an environment show the source, the target and what is lost, need Josh's yes, and take a backup first; if that fails they stop
- [ ] Restoring Production data into another environment warns that real data goes with it
- [ ] A downloaded backup lands outside every repository
- [ ] Proven on Titan Time Development at a time Josh agrees
- [ ] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- Needs Backups Access as well as API Access on the environment.
- A backup file can't be uploaded by token.
