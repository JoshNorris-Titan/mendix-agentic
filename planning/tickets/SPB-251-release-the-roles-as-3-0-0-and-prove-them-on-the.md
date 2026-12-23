---
id: SPB-251
title: Release the roles as 3.0.0 and prove them on the throwaway
type: task
status: in-progress
priority: P2
epic: SPB-247
estimate: M
assignee: josh
labels: []
depends_on: [SPB-250]
requested_by: 
---

# SPB-251 — Release the roles as 3.0.0 and prove them on the throwaway

## Context

The roles ship together, as a major version because skill names change. See SPB-247.

## Acceptance criteria

- [ ] On the throwaway, a visible change runs through all seven roles, and a background-only change skips the Designer.
- [ ] On the throwaway, a ticket with an old approved Gate 1 record is finished under the new version.
- [x] A fresh no-context review of the diff is done and every finding settled.
- [x] Josh has seen the proof and approved the release.
- [x] The changelog says that auto-approve is gone.
- [x] The changelog says what a project gets and which wording in its own rules to update (old name to new name).
- [x] The starter plugin is released with it, requiring 3.x of the suite.
- [x] A proof copy on 2.x is offered 3.0.0 and updates to it.
- [x] 3.0.0 is on `main`, `release` and its tag, and `release` matches the tag's commit.
- [x] `planning/research-notes.md` and the plugin docs match, and the notes page is rebuilt.

## Notes

No rollout ticket per project: each takes the release itself. Titan Time, Talon Scheduler, WebCoQuote and Purchasing have
gate numbers in their own `CLAUDE.md` files; those are reworded as each one updates, from the changelog's list.

## Prep (2026-12-22, read-only)

- **Both plugins must ship.** The starter (2.3.7) requires `mendix-agentic ^2.41.0`, which excludes 3.0.0. Release the starter at the same time requiring `^3.0.0`.
- **Try an update across a major version first**, on a proof copy: this is the first 3.x, and projects record a 2.x version in `mendix-project.json`. `upgrade-suite` and session start's release check need to offer it.
- **The personal skill must match before the release tests run.** `gate-1-core.test.mjs` compares it with the suite and fails on a difference, so update this machine's copy just before the full run (first item of SPB-252).
- **Release steps:** *Releasing* in `plugins/mendix-agentic/README.md` (lock, bump, three test sets, tag, `main`, `release`, tag push, unlock). Run each set's files in parallel except `screen-demo-live`, which takes its own lock.
- **Changelog list, lines that mention gates:** Titan Time `CLAUDE.md` 6, `main/CLAUDE.md` 17, `shared/CLAUDE.md` 17, `tests/CLAUDE.md` 2; WebCoQuote 11; Purchasing 4; Talon Scheduler 1.

## Evidence (2026-12-22)

- Released: `release` and both tags (`mendix-agentic--v3.0.0`, `mendix-starter--v3.0.0`) are at fc267ab5, which is on `main`. The starter requires `^3.0.0`.
- Josh approved from `planning/reviews/spb-248-proof.html`, which said no whole ticket had been run yet.
- Update: the throwaway on studio-box-2 was offered 3.0.0 and went from 2.34.1 to it with its own old updater. In a sandbox, 2.45.0 to 3.0.0 with the suite alone, and with the
  starter too (see SPB-274).
- Reviews: three fresh ones in all; every finding settled in SPB-248's evidence.
- **Still open:** the two walks through a whole ticket on the throwaway (new, and with an old Gate 1 record).
