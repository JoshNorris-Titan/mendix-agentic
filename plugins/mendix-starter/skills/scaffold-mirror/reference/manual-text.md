# Workspace rules for the mirror

Since suite 1.7.0 (SPB-111) nothing about the mirror is written into a new app's `CLAUDE.md`. Gate 3
and the styling fast lane are in the suite's `mendix-agentic:gate-3-mirror` skill, and the mirror's
own rules are in `mirror/CLAUDE.md`. A workspace made before then carries a `mirror` section in its
`CLAUDE.md` that can be cut once it loads suite 1.7.0 or later.

Not decided, raise rather than build:
- an axe accessibility scan of the mirrored pages at Gate 3 (Playwright is already installed);
- the screenshot comparison for the styling fast lane, dropped on purpose; it can come back if
  styling side effects start to bite.
