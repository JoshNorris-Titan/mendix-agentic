# Ameristar Orion X

Proof-of-concept app for Ameristar.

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

- **No Core 905 Navigation folder.** Core's folders are the house style's list without 905.
- **Demo users are on**: the accepted proof-of-concept exception in docs/security.md (the sample
  people, no Administrator). Everything else in the house style's security rules holds.
- **Demo recordings**: the test password is in `MX_TEST_PASSWORD`, never written down. While demo
  users are on, the sample people's password is their demo-user password, which the runtime resets
  at every start.
