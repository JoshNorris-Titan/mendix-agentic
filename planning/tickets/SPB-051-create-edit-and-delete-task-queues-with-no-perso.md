---
id: SPB-051
title: Create, edit and delete task queues with no person
type: story
status: in-progress
priority: P2
epic: 
estimate: M
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-051 — Create, edit and delete task queues with no person

## Context

Task queues (`Queues$Queue`) are how the suite's own patterns run bulk work: one transaction per
batch of 500–1,000 (`validation-and-patterns.md`, `integrations.md`, `docs/starter-decisions.md`).
A ticket that needs a new queue, a change to one, or one removed should be able to do it end to end
without Josh opening Studio Pro.

The Studio Pro MCP server has no tool for queues. What exists today is
`plugins/mendix-agentic/skills/autonomous/scripts/jobs.mjs`, through the model service:

- `queue-new <Module.Name> [--parallel N]`: creates a queue with a `Queues$BasicQueueConfig`.
- `queue-set <Module.Name> --parallel N`: changes only the parallelism.
- `delete queue <Module.Name>` and `show queue <Module.Name>`.

Gaps:

- research-notes (Studio Pro-only steps, 2026-10-28) says queues are "written but not yet valid by
  `mx check`". The script was later fixed to always write a parallelism expression, which was the known
  crash, but no recorded run shows a queue it wrote passing `mx check`.
- Editing covers parallelism only. A queue's other settings can't be changed: cluster-wide or
  per-node, documentation, name, and whatever else 11's `Queues$Queue` schema carries (check
  `ped_get_schema`).
- Deleting a queue that a Call Microflow / Call Java Action still names in its `queueSettings`
  leaves a broken reference. Nothing checks for that first.
- `jobs.mjs` has no tests in `plugins/mendix-agentic/test/`, and the authoring docs don't say how to
  manage a queue (only how to point an action at one).

If this isn't done, every queue change stops for Josh to do it in Studio Pro by hand, or a
script-written queue breaks the build at `mx check` with no warning.

## Acceptance criteria

- [ ] On the throwaway (11.12.6), a queue created with `jobs.mjs queue-new` passes `mx check` with no
      errors, and so does the app after each edit and the delete below. Output saved as evidence.
- [ ] Every setting the 11 queue schema exposes for editing can be changed with `jobs.mjs` (at
      least parallelism, cluster-wide or per-node, and documentation), and each change is read back and
      compared like the existing writes.
- [ ] A queue can be renamed, and the actions that use it still point at it afterwards (or the rename
      refuses and says why).
- [ ] `delete queue` refuses while any microflow action's `queueSettings` names the queue and lists
      those flows. `--force` is the only way past it.
- [ ] A Call Microflow action can be pointed at a queue (and taken off one) by script or a documented
      `model.mjs ops` recipe, and the result passes `mx check`.
- [ ] Tests for the queue commands' argument checks and refusals are in `plugins/mendix-agentic/test/` and pass.
- [ ] `studio-pro-authoring` and `autonomous/reference/tools.md` describe creating, editing and deleting
      a queue, and research-notes records the `mx check` result (then regenerate research-notes.html).
- [ ] Shipped as a suite release (version bump, CHANGELOG entry, `release` branch moved).

## Notes

- Same script handles scheduled events, which have the same "not yet valid by `mx check`" note.
  That's out of scope here; it's SPB-052.
- Gate 1 (2026-11-19): `planning/reviews/spb-051-gate-1.html`. Proposed: rename and delete go through
  `restructure.mjs`, which already renames a document and updates its references. On delete it stops on a
  `queueSettings.queue` reference, since `queue` isn't one of its pointer properties, or repoints it with
  `--replace-with`. No second copy in `jobs.mjs`.
- Prove it on the throwaway (`planning\tools\open-app.ps1 -App throwaway`), never a real checkout.
