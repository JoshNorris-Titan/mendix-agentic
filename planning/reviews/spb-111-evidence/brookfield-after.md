# Brookfield Timesheet ISV

Timesheet app for Brookfield, generalized from the Titan Time app for a different client.

This file holds this project's own rules only. The general rules come from the mendix-agentic suite
at the start of every session (its core), and the detail is in the suite's skills: this app follows
the starter's house style (`conventions: "starter"` in `.claude/mendix-project.json`). Where this file
and the suite disagree, this file wins. Keep it short: rules that are true in every session here,
nothing step-by-step.

## Where things are

- `main/`: the Mendix app (App.mpr), always on main. Its own git repo; Josh commits it
  from Studio Pro.
- `mirror/`: the UI mirror (its own repo), once set up.
- `docs/`: decisions and reference that outlive a ticket.
- `.claude/mendix-project.json`: project facts and settings the suite reads.

Every session starts here, in the workspace root.

## This project's rules

- **Studio Pro stays on 11.12.6** (LTS, the client's choice): never upgrade it. Whether a
  connection write is on disk at once on 11.12.6 is what the setup re-test records; until then
  treat disk as the last save.
