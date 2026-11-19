---
id: SPB-052
title: Sessions create, change and delete scheduled events
type: story
status: done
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

- [x] On the throwaway (11.12.6) and `ameristar-proof` (11.15), an event created by `jobs.mjs event-new` passes
      `mx check` with no errors, and so does the app after each change, rename and delete below. A control
      step shows `mx check` sees the writes. Output saved as evidence.
- [x] `event-new` / `event-set` take every schedule kind the 11 schema offers, and `event-set` can change the
      microflow, start time, time zone, overlap behaviour, documentation and enabled. Each write is read back.
- [x] New events use the app's scheduled-event time zone by default (Q1); a flag still allows UTC.
- [x] An event can be renamed (`jobs.mjs rename event`, through `restructure.mjs`).
- [x] Deleting a microflow a scheduled event runs deletes the event too and lists it in the plan (Q2);
      renaming or moving the microflow repoints the event. Either way the app passes `mx check`.
- [x] The event command checks run as library code (`jobs-core.mjs`) with tests in
      `plugins/mendix-agentic/test/`, plus restructure cases for the event; all pass (apart from the two
      known SPB-048 failures, if still open).
- [x] `tested-limits.md`, `studio-pro-authoring` (`scripts.md` and wherever events are named as Josh's step),
      `autonomous/reference/tools.md` and research-notes (html regenerated) describe managing events.
- [x] Shipped as a suite release (version bump, CHANGELOG, `release` branch moved) after a fresh-context
      review of the diff.

## Notes

- Gate 1 (2026-11-19): `planning/reviews/spb-052-gate-1.html`, answered with the recommendations.
- Mirror SPB-051 (task queues): `planning/tools/prove-queues.mjs` and `prove-queue-commands.mjs` are the
  pattern for the spike and the command proof.
- Prove it on the throwaway (`planning\tools\open-app.ps1 -App throwaway`), never a real checkout.
- If a schedule kind can't pass `mx check` on a version, record why here and refuse it on that version.
- Decided mid-flight (two-way door): `jobs.mjs delete event` goes through `restructure.mjs`, so its usual rule
  applies and the event's microflow is deleted along with it when nothing else uses it (listed in the plan).
  Raised with Josh at hand-back; Josh (2026-11-19): keep it as is.
- Filed SPB-054: the starter still has Josh create its scheduled events (Sitting B2, add-email).

**Evidence (2026-11-19).** Files in `planning/reviews/spb-052-evidence/`.

- *Schema:* `schema-11.12.6.txt`, `schema-11.15.0.txt`: the same event and eight schedule kinds on both.
- *Spike:* `prove-events.mjs` on the throwaway (11.12.6) and `ameristar-proof` (11.15.0): baseline 0 errors, then 0
  after every step: create (daily, Server), all eight kinds, microflow, start/UTC/overlap/doc, enabled, rename,
  excluded, cleanup. Controls: missing microflow `CE1613`, no schedule `CE0190`. Probe: hourOfDay 25 passes
  `mx check` (so the tool range-checks). `events-spike-*.json`.
- *Commands:* `prove-event-commands.mjs` runs `jobs.mjs`'s `runJobs` with `restructure.mjs`'s `makePlan` +
  `applyChecked` + `cliChecks`, `mx check` after every step, on both versions: event-new (Server, disabled), event-set
  for all eight kinds, microflow/UTC/overlap/start/doc/enabled, excluded on/off; refusals (microflow with a parameter,
  missing microflow, 25:00, duplicate); rename event; rename of its microflow (event repointed); delete of its
  microflow (event deleted along, listed); move into a folder; delete event. `event-commands-*.json`.
- *Tests:* `node --test plugins/mendix-agentic/test/*.test.mjs`: 580 pass, 0 fail (`jobs-events.test.mjs` new,
  5 event cases in `restructure.test.mjs`). The SPB-048 failures did not show.
- *Review (fresh no-context subagent):* no serious bugs. Fixed: `--start` took impossible and junk dates and read a
  zoneless time as local (now strict: date = midnight UTC, date-time needs a zone); deleted events listed under
  "nothing else used it" and skipped the leftovers check (own list, SCHEDULED EVENTS DELETED, now checked);
  `--replace-with` could point an event at a microflow with parameters (now a STOP); `A.B.C` names got past the
  duplicate check (event-new and queue-new now need exactly Module.Name); `delete event --to` was ignored (refused).
  Its sixth point (deleting an event takes its microflow along) is the decision above.
- *After the fixes:* 580/580 tests; `prove-event-commands.mjs` ALL PASS on both versions, 21 steps each (now with
  the move into a folder), `mx check` 0 errors after every step and after cleanup.
- *Release:* mendix-agentic 2.19.0 (commit `9cc329d`, tag `mendix-agentic--v2.19.0`).
  `git ls-remote origin refs/heads/release` = `9cc329d`, the tag's commit.
