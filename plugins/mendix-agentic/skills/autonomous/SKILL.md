---
name: autonomous
description: The autonomous mode of the mendix-agentic workflow — a ticket runs from plan to its own pushed ticket branch with no person in the loop except Josh pressing Approve on a review page, for the plan and then the mirror. Anything with no route is parked and shown, never handed over half done. Use when Josh says "run SPB-123 hands-off", "run this ticket autonomously", "switch the autonomous mode on", "onboard this project", or when a prompt names a ticket and Phase A, B or C of this skill (that prompt comes from run.mjs).
---

# Autonomous mode

The starter's gates (`gate-2-plan` to `gate-7-summary`) normally stop and ask Josh in chat. In this
mode they don't: Josh approves twice, on a review page served on this machine, and every other
decision is made and recorded by the agent, or the ticket is parked. Nothing merges to `main` by
itself; a finished ticket is pushed to `ticket/<id>` for Josh.

The scripts are in this skill's `scripts/` folder (written `<scripts>` below). Run them from the
workspace root.

## If a prompt names a phase

You are the run. Read `reference/run.md` and do that phase only, then end your turn.

## Switching it on (once per workspace)

`node <scripts>/setup.mjs [--review-port <n>]`. It writes the `autonomous` block into
`.claude/mendix-project.json`, pre-approves the `mendix` MCP server, and makes `work/tickets/`.
It leaves tool permissions alone: the kickoff gives its unattended sessions the tools a run needs.
Give each workspace its own review port (8810, 8811, …) so two can run at once. `--off` switches
it off again; with it off the approval hook and the scripts leave the workspace alone and the
gates behave as before.

**The approval check binds only a hands-off run.** In a run's sessions (the kickoff marks them),
the approval hook refuses every Studio Pro write and every mirror edit unless the current ticket's
plan (and mirror) are approved on the review page. A session Josh drives by hand in the same
workspace isn't held by it and keeps the project's own gates.

**A project with its own way of working** (its own rules, mirror and gates, like Titan Time) names
them in a `workflow` block in `.claude/mendix-project.json`, and the run follows its steps in
place of the starter's gate skills (`reference/run.md`). Two more setup switches fit such a
project: `--commit-via studio-pro` when a command-line commit would break its deploys, and
`--load-plugin` when the workspace doesn't enable the starter itself, so only the run's sessions
load it and Josh's own sessions there never do.

The no-person Studio Pro routes are proven per Studio Pro version (`config.mjs` →
`PROVEN_VERSIONS`), so far **11.12.6 and 11.12.2**, not the 11.15 the rest of the starter targets. On any
other version `kickoff.ps1` and `run.mjs` refuse until the project's onboarding has proven them;
its own proof runs pass `--unproven` (`-Unproven` to the kickoff).

## Running a ticket (when Josh asks)

1. The ticket's text goes in `work/tickets/<TICKET>.md` (copy it from the ticket system).
2. Start the review page server once, in the background: `node <scripts>/serve.mjs`.
3. Start the run in the background: `node <scripts>/run.mjs <TICKET> --branch`. It starts Studio
   Pro if needed, runs Phase A, prints the plan page's address and waits for Josh's approval, then
   carries on by itself through Phase B (unless the plan skips the mirror) and Phase C.
4. Give Josh the address when it prints one, then stay out of the way. The run ends with
   `run done`, `run parked` or `run stopped` and a reason; its record is in
   `.claude/state/autonomous/tickets/<TICKET>-run.json`. A phase ends when its session does: whatever
   the session left running (such as the mirror's dev server) is stopped then, and listed in that
   phase's `leftRunning`. Studio Pro, the review page server and hooks are kept. A session still
   waiting on a background command 10 s after its result is ended there (`endedByRun`) and counts
   by that result.

A stopped run picks up with `--from B|C`. A parked ticket's page says what was missing; the
checkout is back at its restore point and nothing was pushed.

**A batch** is one ticket after another: start the next when the last one ends. A done run closes
Studio Pro and puts the project's own mirror and tests repos back on main; the next `--branch`
start takes the checkout from the last ticket's branch back to main, brought up to date with the
remote, and refuses if anything there is left uncommitted.

## What lives where

- `reference/run.md`: what each phase does and the rules that replace "ask Josh".
- `reference/tools.md`: the Studio Pro steps the connection can't do, and the scripts that do them.
- `.claude/state/autonomous/`: the current ticket, restore points, gate results, run records,
  session logs and the served review pages (kept out of the workspace backup).
- `work/plans/<TICKET>.md`: the plan; Josh's approvals are recorded in it, pinned to its text.
