---
id: SPB-251
title: Release the roles as 3.0.0 and prove them on the throwaway
type: task
status: backlog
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
- [ ] A fresh no-context review of the diff is done and every finding settled.
- [ ] The changelog says what a project gets and which wording in its own rules to update (old name to new name).
- [ ] 3.0.0 is on `main`, `release` and its tag, and `release` matches the tag's commit.
- [ ] `planning/research-notes.md` and the plugin docs match, and the notes page is rebuilt.

## Notes

No rollout ticket per project: each takes the release itself. Titan Time, Talon Scheduler, WebCoQuote and Purchasing have
gate numbers in their own `CLAUDE.md` files; those are reworded as each one updates, from the changelog's list.
