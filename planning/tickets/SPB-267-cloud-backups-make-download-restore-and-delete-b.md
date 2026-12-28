---
id: SPB-267
title: cloud-backups — make, download, restore and delete backups
type: story
status: cancelled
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
- [x] Restore and emptying an environment show the source, the target and what is lost, need Josh's yes, and take a backup first; if that fails they stop
- [x] Restoring Production data into another environment warns that real data goes with it
- [x] A downloaded backup lands outside every repository
- [ ] Proven on Titan Time Development at a time Josh agrees
- [ ] After the suite restores Production's data into another environment, a deploy there asks first and says why (from SPB-285; the yes as SPB-298 has it)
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

### Evidence so far (2026-12-23)

- `plugins/mendix-agentic/test/portal-backups.test.mjs` (17 tests) against a stand-in; with the other Portal tests 58 of 58. Nothing has been changed on real Mendix.
- Every change planned against the real Titan Time Development, and a Production download: right each time.
- Three fresh reviews: 10, 4 and 2 findings, all fixed; the last two fixes had no review of their own.
- Added: a test environment's own backup counts as real people's data after Production's was restored there by the suite (from changes.jsonl), for restores and downloads.
- Full tests: 1,446 passed, 7 skipped, 5 failed: two fixed (runbook wording, stand-in timing), three only on the busy machine and passed when repeated.
- The trial needs Josh: the permission box can only be answered by him, in a Titan Time session started with `--plugin-dir` on this worktree (checked: it then loads 3.4.0 only). Steps: `planning/reviews/spb-267-proof.html`.

**Blocked 2026-12-23: waits for Josh at the keyboard.** A real restore needs the yes he types; the code made for it ran out unused, and nothing was restored. Everything else is built, tested and reviewed, and is on branch `worktree-spb-267-cloud-backups` for version 3.5.0. Trial: make a new backup of Titan Time Development (it got build 2.6.77 since the last one), plan the restore, he types the words, check the app and its data, then a yes for each of the trial backups ("Trial", "Trial 2") and delete the downloaded file in `Mendix backups\Titan Time`.

**Cancelled 2026-12-28 by Josh.** No live trial: assume it works, and file a bug if something turns up. The code isn't released yet; it ships with SPB-298, whose branch is built on it.
