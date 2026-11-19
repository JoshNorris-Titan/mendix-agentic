---
id: SPB-052
title: Sessions create, change and delete scheduled events
type: story
status: in-progress
priority: P2
epic: 
estimate: L
assignee: josh
labels: [authoring, suite]
depends_on: []
requested_by: 
---

# SPB-052 — Sessions create, change and delete scheduled events

## Context

Josh asked (2026-11-19) for sessions to create, change and delete scheduled events (SCEs) without him
opening Studio Pro. The MCP connection has no tool for them (`tested-limits.md`: create refused, read not
reachable).

What exists already: `plugins/mendix-agentic/skills/autonomous/scripts/jobs.mjs` (since 0.8.0), through the
model service:

- `event-new <Module.Name> <Module.Microflow> --daily HH:MM | --hourly N`: writes an 11-style `schedule`
  element, `enabled: false`, `timeZone: "UTC"`, start now.
- `event-set <Module.Name> --daily | --hourly | --enabled true|false`.
- `delete event <Module.Name>` and `show event <Module.Name>`.

Gaps:

- research-notes (2026-10-28) says events are "written but not yet valid by `mx check`" (`CE0190`, Legacy
  kind). `jobs.mjs` was later changed to write a `schedule`, but no recorded run shows one passing `mx check`.
- Only two schedule kinds. Studio Pro offers more (every N minutes, weekly on chosen days, monthly, ...;
  check `ped_get_schema`).
- `event-set` can't change the microflow, start time, time zone, overlap or documentation, and there is no
  rename.
- `restructure.mjs`: deleting a microflow a scheduled event runs stops ("can't be taken out"), because the
  event's `microflow` isn't one of its take-out cases. Rename/move should repoint it already; unproven.
- No tests for the event commands; `tested-limits.md` and `scripts.md` still say events are Josh's step;
  `studio-pro-authoring` doesn't point interactive sessions at `jobs.mjs` for events.

If this isn't done, every ticket that needs a scheduled job stops for Josh, and deleting a microflow an event
runs stops too.

## Decisions (Josh, Gate 1 2026-11-19)

- **Q1: Time zone.** New events follow the app's own scheduled-event time zone (Studio Pro's "server" option,
  i.e. `scheduledEventTimeZoneCode`), not UTC. "Daily at 04:00" means 04:00 business time.
- **Q2: Deleting the microflow an event runs.** The event is deleted too, and listed in the restructure
  plan that is approved before anything is deleted. Same rule as anything that only existed for the
  deleted thing.

## Acceptance criteria

- [ ] On the throwaway (11.12.6) and `ameristar-proof` (11.15), an event created by `jobs.mjs event-new` passes
      `mx check` with no errors, and so does the app after each change, rename and delete below. A control
      step shows `mx check` sees the writes. Output saved as evidence.
- [ ] `event-new` / `event-set` take every schedule kind the 11 schema offers, and `event-set` can change the
      microflow, start time, time zone, overlap behaviour, documentation and enabled. Each write is read back.
- [ ] New events use the app's scheduled-event time zone by default (Q1); a flag still allows UTC.
- [ ] An event can be renamed (`jobs.mjs rename event`, through `restructure.mjs`).
- [ ] Deleting a microflow a scheduled event runs deletes the event too and lists it in the plan (Q2);
      renaming or moving the microflow repoints the event. Either way the app passes `mx check`.
- [ ] The event command checks run as library code (`jobs-core.mjs`) with tests in
      `plugins/mendix-agentic/test/`, plus restructure cases for the event; all pass (apart from the two
      known SPB-048 failures, if still open).
- [ ] `tested-limits.md`, `studio-pro-authoring` (`scripts.md` and wherever events are named as Josh's step),
      `autonomous/reference/tools.md` and research-notes (html regenerated) describe managing events.
- [ ] Shipped as a suite release (version bump, CHANGELOG, `release` branch moved) after a fresh-context
      review of the diff.

## Notes

- Gate 1 (2026-11-19): `planning/reviews/spb-052-gate-1.html`, answered with the recommendations.
- Mirror SPB-051 (task queues): `planning/tools/prove-queues.mjs` and `prove-queue-commands.mjs` are the
  pattern for the spike and the command proof.
- Prove it on the throwaway (`planning\tools\open-app.ps1 -App throwaway`), never a real checkout.
- If a schedule kind can't pass `mx check` on a version, record why here and refuse it on that version.
