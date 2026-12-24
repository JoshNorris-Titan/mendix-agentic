---
id: SPB-274
title: Upgrading an app that has the starter ends in REFUSED though the suite moved
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [upgrade-suite]
depends_on: []
requested_by: 
---

# SPB-274 — Upgrading an app that has the starter ends in REFUSED though the suite moved

## Context

Found while testing 3.0.0 (2026-12-22). When an app has the starter installed too, Claude Code picks the suite by its release tag and records
the version with a suffix: `3.0.0-01b9fe79e66d`, not `3.0.0`. `upgrade.mjs` compares the text exactly, so it would answer REFUSED after the suite
has in fact moved, leave the starter on its old version and not record the new one. Likely true of every release, not only 3.0.0. New apps only:
none of the projects on studio-box-2 has the starter. The 3.0.0 changelog gives the way round it.

## Acceptance criteria

- [ ] An upgrade of an app with the starter installed ends with both on the newest release and the plain version recorded.
- [ ] Session start and the upgrade check read a suffixed version as its plain one, so the app isn't called behind when it is current.
- [ ] A test covers a suffixed installed version.

## Notes

- Seen with `claude plugin update` in a sandbox (its own CLAUDE_CONFIG_DIR, GitHub address pointed at a local clone): suite 2.45.0 and starter 2.3.7 to
  `3.0.0-01b9fe79e66d` and 3.0.0. That `upgrade.mjs` then refuses is by reading (its check after the update), not run.
