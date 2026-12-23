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

### Decisions (Josh, 2026-12-23: every recommended answer on `planning/reviews/spb-267-project-manager.html`)

- Trial on Titan Time Development once he says it's a good moment: make, download, restore, delete. Emptying only against a stand-in.
- After a restore the app starts again if it was running; after Production data goes into another environment it stays stopped and Claude asks.
- Downloading a Production backup asks each time.
- Downloads go to "Mendix backups" in the Windows user folder, one folder per project, kept until he deletes them; any older than 30 days are mentioned at the next download.
- Show proof before the release.
