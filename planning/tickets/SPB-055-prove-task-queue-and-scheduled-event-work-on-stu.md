---
id: SPB-055
title: Prove task queue and scheduled event work on Studio Pro 11.12.2
type: story
status: in-progress
priority: P2
epic: 
estimate: M
assignee: josh
labels: [authoring, suite]
depends_on: []
requested_by: 
---

# SPB-055 — Prove task queue and scheduled event work on Studio Pro 11.12.2

## Context

2.18.0 (SPB-051, task queues) and 2.19.0 (SPB-052, scheduled events) were proven with mx check on 11.12.6 and 11.15.0 only. Titan Time, WebCoQuote, DataConnect and Purchasing run 11.12.2, so on those four the new jobs.mjs commands and restructure.mjs's queue/event handling are unproven. Josh asked (2026-11-19) to include 11.12.2.

## Acceptance criteria

- [ ] The SPB-051 and SPB-052 proof scripts (`prove-queues`, `prove-queue-commands`, `prove-mf-build-queue`, `prove-events`, `prove-event-commands`) run on `tt-proof` (11.12.2) and every step passes `mx check`; evidence saved under `planning/reviews/spb-051-evidence/` and `spb-052-evidence/` as `*-tt-proof.json`, plus `schema-11.12.2.txt`
- [ ] Anything that fails on 11.12.2 is fixed in the suite in this ticket (Josh: fix everything here, no refuse-and-ticket), and the five proofs re-run clean on 11.12.2, 11.12.6 and 11.15.0
- [ ] Docs say 11.12.2 where they now say "11.12.6 and 11.15.0" for queues and events (`autonomous/reference/tools.md`, `studio-pro-authoring/reference/scripts.md`, research notes regenerated)
- [ ] Released as a patch (or minor if code changed) with a CHANGELOG entry naming the four 11.12.2 projects, `release` branch moved to the tag

## Notes

Gate 1 approved 2026-11-19 (`planning/reviews/spb-055-gate-1.html`): Josh closes WebCoQuote himself and says so; fix everything that fails on 11.12.2 in this ticket.
