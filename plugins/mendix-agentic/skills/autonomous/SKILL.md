---
name: autonomous
description: The autonomous mode of the mendix-agentic workflow — a ticket runs from plan to its own pushed ticket branch with no person in the loop except Josh pressing Approve on a review page for the plan. Anything with no route is parked and shown, never handed over half done. Use when Josh says "run this ticket hands-off", "run this ticket autonomously", "switch the autonomous mode on", "onboard this project", or when a prompt names a ticket and Phase A or C of this skill (that prompt comes from run.mjs).
---

# Autonomous mode

The suite's roles (`project-manager` to `release-manager`) normally stop and ask Josh in chat. In this
mode they don't: Josh approves the plan once, on a review page served on this machine, and every other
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
Each workspace needs its own review port (8810, 8811, …) so two can run at once: setup moves on from
one that a workspace it knows uses (beside this one, or listed on this machine by setup or the review
page server), and the workspace doctor warns about a clash. Setups on one machine take turns: a setup
waits up to 30 s for the one holding the lock, then runs without it, with a note. A running setup
keeps its lock's time fresh between its steps, so a lock over a minute old is almost always a setup
that was killed mid-run, and the next setup takes it over at once (the exception: a single step that
takes over a minute, such as reading one folder on a share that doesn't answer, can let another setup
take a live setup's lock); to skip the wait on a younger one left by a killed
setup, delete `%LOCALAPPDATA%\mendix-agentic\workspaces\setup.lock`. `--off` switches
it off again; with it off the approval hook and the scripts leave the workspace alone and the
roles behave as before.

**The approval check binds only a hands-off run.** In a run's sessions (the kickoff marks them),
the approval hook refuses every Studio Pro write unless the current ticket's
plan is approved on the review page. A session Josh drives by hand in the same
workspace isn't held by it and keeps the project's own stops.

**A project with its own rules** (like Titan Time) names its rules files in `workflow.rules`, and a
run reads them before anything else; the roles are the suite's seven in every project
(`reference/run.md`). A run refuses while `.claude/mendix-project.json` still has settings the
suite retired with the mirror; the workspace doctor lists them. Two more setup switches fit such a
project: `--commit-via studio-pro` when a command-line commit would break its deploys, and
`--load-plugin` when the workspace doesn't enable the starter itself, so only the run's sessions
load it and Josh's own sessions there never do.

The no-person Studio Pro routes are proven per Studio Pro version (`handsOff` in
`lib/studio-pro-versions.mjs`): **all 16 from 11.12.2 to 11.18.0**, each by one small ticket (a flow and its
unit test) on a test app that went from the plan to a pushed branch, committed through git. Those runs made no screen, layout or mapping and
didn't use `--commit-via studio-pro` (`reference/tools.md`). On any
other version `kickoff.ps1` and `run.mjs` refuse until the project's onboarding has proven them;
its own proof runs pass `--unproven` (`-Unproven` to the kickoff).

## Running a ticket (when Josh asks)

1. The ticket's text goes in `work/tickets/<TICKET>.md` (copy it from the ticket system).
2. Start the review page server once, in the background: `node <scripts>/serve.mjs`.
3. Start the run in the background: `node <scripts>/run.mjs <TICKET> --branch`. It starts Studio
   Pro if needed, runs Phase A, prints the plan page's address and waits for Josh's approval, then
   carries on by itself through Phase C.
4. Give Josh the address when it prints one, then stay out of the way. The run ends with
   `run done`, `run parked` or `run stopped` and a reason; its record is in
   `.claude/state/autonomous/tickets/<TICKET>-run.json`. A phase ends when its session does: whatever
   the session left running (such as a dev server) is stopped then, and listed in that
   phase's `leftRunning`. Studio Pro, the review page server and hooks are kept. A session still
   waiting on a background command 10 s after its result is ended there (`endedByRun`) and counts
   by that result.

A stopped run picks up with `--from C`. A parked ticket's page says what was missing; the
checkout is back at its restore point and nothing was pushed.

**A batch** is one ticket after another: start the next when the last one ends. A done run closes
Studio Pro and puts the project's own tests repo back on main; the next `--branch`
start takes the checkout from the last ticket's branch back to main, brought up to date with the
remote, and refuses if anything there is left uncommitted (generated files that a start of the app in
Josh's own session rewrote are put back instead, with copies: `reference/run.md`).

## What lives where

- `reference/run.md`: what each phase does and the rules that replace "ask Josh".
- `reference/tools.md`: the Studio Pro steps the connection can't do, and the scripts that do them.
- `.claude/state/autonomous/`: the current ticket, restore points, gate results, run records,
  session logs and the served review pages (kept out of the workspace backup).
- `work/plans/<TICKET>.md`: the plan; Josh's approval is recorded in it, pinned to its text.
