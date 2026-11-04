---
id: SPB-108
title: Move this plan and its tickets into the mendix-agentic repository
type: chore
status: in-progress
priority: P1
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-108 — Move this plan and its tickets into the mendix-agentic repository

## Context

Josh chose (SPB-099 section 6) to move this plan into the suite's repository, so a ticket that
changes the suite sits beside the change and the work is backed up (this folder has no git remote). Decided in SPB-099 (2026-11-03); the record is `reviews/spb-099-proposal.html` and SPB-099's Notes.
Do it once the repository is renamed (SPB-100).

## Acceptance criteria

- [ ] The tickets, `PLAN.md`, the ticket skills (`now`, `finish`, `ticket` and `.claude/lib`), `reviews/` and the still-true research are in `planning/` in the mendix-agentic repository, and the skills run from there
- [ ] Ticket ids continue from the highest issued; every existing ticket keeps its id
- [ ] This folder's `CLAUDE.md` says it is an archive of the box-era research and points at the new home; the box pages and `spikes/` stay here with their history
- [ ] The project memory and the repository's own `CLAUDE.md` point at the new home
- [ ] `now` and `ticket validate` run clean in the new place

## Notes

