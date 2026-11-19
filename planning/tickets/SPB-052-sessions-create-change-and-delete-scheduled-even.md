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

Josh asked (2026-11-19) for sessions to create, change and delete scheduled events (SCEs). Today they are Josh's Studio Pro step: `tested-limits.md` says the MCP connection refuses to create one and can't read one, `read-unit.mjs --summary` reads them from disk only, and SPB-037's `restructure.mjs` stops and names any scheduled event that depends on something being deleted, moved or renamed. Every ticket that needs a nightly job, a cleanup or a sync therefore stops for Josh.

What is already known (research notes, SPB-016 spike):

- `ScheduledEventApi.createUnit` fails (500) on its own default element; the default `startDateTime` is `""`.
- A full unit (date, name, interval, microflow) through `ModelAccessApi.createUnit` is written, read back and kept after a reopen, and Studio Pro's Errors pane shows 0 — but `mx check` rejects it as the removed Legacy kind (`CE0190`). An 11 event needs a `schedule` element, not `interval`/`intervalType`.
- The C# extensions API has no scheduled event types.

If this isn't done, scheduled-event work keeps landing on Josh, and deletes/renames of a microflow an event calls keep stopping.

## Acceptance criteria

- [ ] A probe on `throwaway` (11.12.6) and `ameristar-proof` (11.15) records, per Studio Pro version, a route that creates a scheduled event with an 11-style `schedule` (at least a daily-at-time and an every-N-minutes event) that passes `mx check` with no errors and survives a Studio Pro reopen. Findings are in this ticket's Notes.
- [ ] The same probe records a route to change an existing event (microflow, schedule, start time, enabled, name) and to delete one, each passing `mx check`.
- [ ] A suite helper (in `studio-pro-authoring/scripts/`) does create / change / delete, refuses Marketplace and System modules, checks the name against the naming rules, checks the target microflow exists and takes no parameters, and reads the result back with `read-unit.mjs --summary`.
- [ ] Events are written `enabled: false` unless Josh asks otherwise, and the helper's output says the Portal switches them on.
- [ ] `restructure.mjs` repoints (rename/move) or removes (delete) a scheduled event that depends on the item instead of stopping, and its report lists the event.
- [ ] `tested-limits.md`, the `studio-pro-authoring` reference pages, autonomous `tools.md` and `planning/research-notes.md` (regenerated `.html`) are updated; the "Create a scheduled event — refused" rows are replaced.
- [ ] Tests cover the helper's refusals and argument checks; the plugin's tests pass.
- [ ] Shipped as a plugin release (version bump, CHANGELOG, `release` branch moved) after a fresh-context review of the diff.

## Notes

- If no route passes `mx check` on a version, record why here and keep that version as Josh's Studio Pro step (the helper refuses with a clear message), rather than shipping an event `mx check` rejects.
- Related: SPB-037 (restructure, which names scheduled events as MCP-uneditable dependents), SPB-016 spike findings, `app-settings.md` (scheduled event time zone).
