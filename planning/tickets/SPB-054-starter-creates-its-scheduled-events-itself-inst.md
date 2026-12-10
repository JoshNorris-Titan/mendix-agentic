---
id: SPB-054
title: Starter creates its scheduled events itself instead of Sitting B2
type: story
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [starter]
depends_on: [SPB-052]
requested_by: 
---

# SPB-054 — Starter creates its scheduled events itself instead of Sitting B2

## Context

Found while working SPB-052 (2026-11-19). The suite can now create scheduled events with `jobs.mjs event-new`
(proven through `mx check` on 11.12.6 and 11.15.0). The starter plugin still treats them as Josh's Studio Pro
step: Sitting B2 (`ChangeLog_Prune` in `new-mendix-project/reference/manual-steps.md` and
`scaffold-core-module/SKILL.md`), `add-email` (`SendQueuedEmails`), and `scheduled-jobs.md` /
`environments.md`, which say the connection can't reach scheduled events.

If this isn't done, every new app still has Josh create its scheduled events by hand.

## Acceptance criteria

- [ ] `scaffold-core-module` creates `Core.ChangeLog_Prune` with `jobs.mjs event-new` (daily 04:00, Server time),
      moves it into `997. Scheduled Events`, and Sitting B2 is gone from `manual-steps.md`.
- [ ] `add-email` creates `SendQueuedEmails` the same way (every 2 minutes) instead of a Studio Pro step.
- [ ] Events still start disabled; whether the starter's events should be enabled for local runs is decided
      and written down (the old B2 said "enabled").
- [ ] Starter docs no longer say the connection or Claude can't make scheduled events.
- [ ] Shipped as a starter release.

## Notes

- Out of scope for SPB-052, which was the suite only.
