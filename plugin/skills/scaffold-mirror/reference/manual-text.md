# Workspace manual text for the mirror

Already in the workspace manual template (`scaffold-workspace/templates/CLAUDE.md`): the
`<!-- section: mirror (scaffold-mirror) -->` section and the Gate 3 row of the gates table, which
points at the `mendix-starter:gate-3-mirror` skill. A workspace created before plugin 0.5.0 gets
both by copying them from that template.

Not decided, raise rather than build:
- an axe accessibility scan of the mirrored pages at Gate 3 (Playwright is already installed);
- the screenshot comparison for the styling fast lane, dropped on purpose; it can come back if
  styling side effects start to bite.
