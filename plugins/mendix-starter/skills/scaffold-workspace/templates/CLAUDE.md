# {{NAME}}

{{ONE_LINE_PURPOSE}}

This file holds this project's own rules only. The general rules come from the mendix-agentic suite
at the start of every session (its core), and the detail is in the suite's skills: this app follows
the starter's house style (`conventions: "starter"` in `.claude/mendix-project.json`). Where this file
and the suite disagree, this file wins. Keep it short: rules that are true in every session here,
nothing step-by-step.

## Where things are

- `{{CHECKOUT}}/`: the Mendix app ({{MPR}}), always on main. Its own git repo. It is committed
  through the suite's `version-control` skill, by Josh, or by a hands-off run's `commit.mjs`; Claude
  never commits it with plain git by hand.
- `docs/`: decisions and reference that outlive a ticket.
- `.claude/mendix-project.json`: project facts and settings the suite reads.

Every session starts here, in the workspace root.

## This project's rules

Where this app differs from the suite and the starter's house style, and why. None yet.
