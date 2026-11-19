---
id: SPB-051
title: Create, edit and delete task queues with no person
type: story
status: done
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

## Plan

1. **Spike on the throwaway (11.12.6), then the 11.15 proof copy.** Read the schemas (`ped_get_schema`)
   for `Queues$Queue`, its config kinds, `Queues$QueueSettings` and the retry element. Create a queue
   with `jobs.mjs queue-new` and run `mx check`. Point a Call Microflow at it, with and without retries,
   and run `mx check` again. Find the op that takes `queueSettings` off an action (`setProperty` to null
   or `removeElement`). Note what Studio Pro's own editor writes that a raw write leaves out.
2. **`jobs.mjs` queue settings.** `queue-new` and `queue-set` take a flag for every editable setting the
   spike finds (at least `--parallel`, `--cluster-wide true|false`, `--doc`). Each write is read back
   with `expect()`. The argument parsing moves into a pure `jobs-core.mjs` so tests can run without
   Studio Pro.
3. **`jobs.mjs` queue-use / queue-off.** `queue-use <Module.Flow> --call <Module.Called> --queue
   <Module.Queue> [--retries N --retry-wait <spike's units>]` sets `queueSettings` on the matching
   Call Microflow (and Call Java Action) in that flow. `queue-off <Module.Flow> --call <Module.Called>`
   takes it off. With more than one matching call, it refuses and lists them with their ids, and
   `--activity <id>` picks one. Retries are included (Q2).
4. **Rename and delete through `restructure.mjs`.**
   - Rename already repoints every reference. Prove that on a queue in use.
   - Delete: a `queueSettings.queue` reference is taken out by removing that action's `queueSettings`,
     so the step runs the work right away (Q1). It is reported like the other take-outs. `--replace-with`
     still moves those steps to another queue.
   - `jobs.mjs delete queue` and a new `jobs.mjs rename queue` hand off to `restructure.mjs`, so the
     care lives in one place.
5. **`mf-build.mjs`.** Its `queue` field is "unverified on 11.15". Verify it on 11.15, and add retries.
6. **Tests.** `jobs-core` argument checks and refusals. `restructure` fixtures for a queue rename,
   a delete with the reference taken out, and a delete with `--replace-with`.
7. **Docs and release.** `studio-pro-authoring` (validation-and-patterns, system-module),
   `autonomous/reference/tools.md`, research-notes plus the regenerated html. Minor bump, CHANGELOG,
   push `main`, move `release`, then tag.

## Decisions (Josh, Gate 1 2026-11-19)

- **Q1: Deleting a queue still in use, with no replacement named.** The delete goes ahead and those
  steps lose their queue setting, so they run the work right away. Not a stop.
- **Q2: Retries.** Included. Pointing a step at a queue can also set its retry count and wait.

## Acceptance criteria

- [x] On the throwaway (11.12.6), a queue created with `jobs.mjs queue-new` passes `mx check` with no
      errors, and so does the app after each edit, rename and delete below. Output saved as evidence.
- [x] Every setting the 11 queue schema exposes for editing can be changed with `jobs.mjs` (at
      least parallelism, cluster-wide or per-node, and documentation), and each change is read back and
      compared like the existing writes.
- [x] A queue in use can be renamed, and every action that used it points at the new name afterwards.
- [x] Deleting a queue in use, with no replacement named, removes those actions' queue setting (the step
      then runs the work right away) and lists them. With `--replace-with`, they point at the named queue.
      Either way the app passes `mx check`.
- [x] A Call Microflow action can be pointed at a queue (with retries) and taken off one by `jobs.mjs`,
      and the result passes `mx check` on 11.12.6 and on 11.15.
- [x] Tests for the queue commands' argument checks and refusals, and for the restructure queue cases,
      are in `plugins/mendix-agentic/test/` and pass.
- [x] `studio-pro-authoring` and `autonomous/reference/tools.md` describe creating, editing, renaming and
      deleting a queue, and research-notes records the `mx check` result (then regenerate research-notes.html).
- [x] Shipped as a suite release (version bump, CHANGELOG entry, `release` branch moved).

## Notes

- Same script handles scheduled events, which have the same "not yet valid by `mx check`" note.
  That's out of scope here; it's SPB-052.
- Gate 1 (2026-11-19): `planning/reviews/spb-051-gate-1.html`, answered. Agreed: rename and delete go through
  `restructure.mjs`, which already renames a document and updates its references. Today its delete stops on a
  `queueSettings.queue` reference, since `queue` isn't one of its pointer properties. That changes per Q1. No second copy in `jobs.mjs`.
- Prove it on the throwaway (`planning\tools\open-app.ps1 -App throwaway`), never a real checkout.

**Evidence (2026-11-19).** Files in `planning/reviews/spb-051-evidence/`.

- *Spike:* `prove-queues.mjs` on the throwaway (11.12.6) and `ameristar-proof` (11.15.0). Baseline 0 errors, then 0 after
  every step: create, edit (parallelism, cluster-wide, documentation), queue + fixed retry on a call, exponential retry,
  retry off, queue setting off, rename, excluded, cleanup. A control step (call pointed at a missing queue) gave
  `CE1613`, so `mx check` sees the writes. `queues-spike-*.json`, schemas `schema-11.12.6.txt` / `schema-11.15.0.txt`.
- *Criteria 1–5 (the commands):* `prove-queue-commands.mjs` runs `jobs.mjs`'s `runJobs` (the command line's code)
  with `restructure.mjs`'s `makePlan` + `applyChecked` + `cliChecks`. 15 steps, ALL PASS, `mx check` 0 errors after every
  step and after cleanup, on both versions: queue-new, queue-set (parallelism, cluster-wide, doc, excluded on/off),
  queue-use fixed and exponential retry, unknown queue refused, rename queue (call repointed, outcome clean),
  delete --replace-with (call moved, clean), delete with no replacement (call taken off its queue, flows kept,
  clean), queue-use no retry, queue-off, queue-off again refused. `queue-commands-throwaway.json`,
  `queue-commands-ameristar-proof.json`.
- *Criterion 5, new flows:* `prove-mf-build-queue.mjs` sent `mf-build.mjs`'s queued call with an exponential retry over
  MCP on 11.15.0: read back as written, `mx check` 0 errors. `mf-build-queue-ameristar-proof.json`.
- *Criterion 6:* `node --test plugins/mendix-agentic/test/*.test.mjs`: 566 tests, 566 pass, 0 fail (8 new in
  `jobs-core.test.mjs`, 3 queue cases in `restructure.test.mjs`).
- *Criterion 7:* `autonomous/reference/tools.md`, `studio-pro-authoring/reference/scripts.md` and
  `validation-and-patterns.md`, research-notes (SPB-051 note under the Studio Pro-only steps; html regenerated).
- Also changed: `expect()` moved from `model.mjs` to `unit-json.mjs` (still re-exported by `model.mjs`) so `jobs.mjs`
  can be imported as a library without loading a workspace.

- *Review (2026-11-19, fresh no-context subagent):* no important findings. Seven nits, all fixed: mf-build left
  `retry` out when none is given (it wrote `retry: null`, which could break `--compare`) and checks retry numbers
  like `jobs.mjs`; the command line runs from a differently cased path on Windows instead of silently doing
  nothing; a rename or delete keeps its plan in `<workspace>/.claude/state/`, not the temp folder, so an undo
  still has it; a flag with no value is refused; `delete queue X --replace-with X` is refused; a `--parallel`
  constant must be an Integer or Long. After the fixes: 568/568 tests pass, `queue-commands-throwaway.json` rerun
  ALL PASS, and mf-build's queued call proven on 11.15.0 with and without a retry
  (`mf-build-queue-ameristar-proof.json`, `mf-build-queue-no-retry-ameristar-proof.json`), `mx check` 0 errors.
- *Criterion 8:* released as mendix-agentic 2.18.0 (commit `130916b`, tag `mendix-agentic--v2.18.0`).
  `git ls-remote origin refs/heads/release` = `130916b`, the tag's commit.
