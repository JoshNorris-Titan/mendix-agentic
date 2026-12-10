---
id: SPB-054
title: Starter creates its scheduled events itself instead of Sitting B2
type: story
status: done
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

- [x] `scaffold-core-module` creates `Core.ChangeLog_Prune` with `jobs.mjs event-new` (daily 04:00, Server time),
      moves it into `997. Scheduled Events`, and Sitting B2 is gone from `manual-steps.md`.
- [x] `add-email` creates `SendQueuedEmails` the same way (every 2 minutes) instead of a Studio Pro step.
- [x] Events still start disabled; whether the starter's events should be enabled for local runs is decided
      and written down (the old B2 said "enabled").
- [x] Starter docs no longer say the connection or Claude can't make scheduled events.
- [x] Shipped as a starter release.

## Notes

- Out of scope for SPB-052, which was the suite only.

2026-12-10 (autonomous session wave 1):
- Code: 61efc28, 244bc58 (scaffold-core-module SKILL.md step 6 and check 8, reference/scheduled-jobs.md, add-email SKILL.md step 8, email-design.md, change-log.md, environments.md, manual-steps.md; suite jobs.mjs `show` prints the folder).
- Proof: planning/tools/prove-starter-events.mjs on the throwaway (11.12.6), ALL PASS, mx check 0 errors after every step: both events created disabled, Server time, right schedules, moved into Core/997. Scheduled Events; duplicate event-new and --enabled on create refused. Evidence: planning/reviews/spb-054-evidence/.
- Decision (scheduled-jobs.md Gotchas): events stay disabled in the model; SendQueuedEmails on locally would send real mail. To run one locally: jobs.mjs event-set --enabled true.
- Test: plugins/mendix-starter/test/scheduled-events-docs.test.mjs (starter 12/12).
- Review: one no-context round; fixes done (folder read-back, copy-pasteable add-email commands, B6 parking).
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12. Starter now depends on ^2.25.0.
- Follow-up filed: starter setup gets the model service and a write approval so jobs.mjs runs during setup instead of parking.
- Follow-up: SPB-097.
