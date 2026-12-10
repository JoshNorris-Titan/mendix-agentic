---
id: SPB-049
title: Open two apps on the same Studio Pro version at once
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

# SPB-049 — Open two apps on the same Studio Pro version at once

## Context

`open-studio-pro` (and every launcher built on `launch-core.ps1`) refuses while any other Studio Pro of the
same version is open: "they share one MCP port setting". So today two projects on one version (Brookfield and
the throwaway on 11.12.6, or two checkouts of one project) can't be open together, and Josh has to close one
to work on the other.

Why the rule exists (research-notes, MCP port setting, 2026-10-27):

- The MCP port is one value per Studio Pro version (`ModelerSettings` row in `%LOCALAPPDATA%\Mendix\Settings.sqlite`).
- A running Studio Pro writes its whole row back when it closes, so writing the row while one is open is a race:
  last writer wins.
- Changing the port in Preferences moves a running Studio Pro's server at once.

What is **not** known, and decides whether this can work: whether a running Studio Pro only reads the port at
start-up. If it does, the launcher can write app B's port while app A is open, start B, and A keeps serving on
its own port. The write-back on close then only matters to the next launch, and every launch sets the port
again anyway. If a running Studio Pro notices the outside write and moves, this can't be done this way and the
ticket ends with that finding.

## The plan

**Step 1 — spike (on the throwaway plus a copy, never a real checkout).** Open the throwaway on 11.12.6 at
7796. Make a second copy of it (with a local bare remote, per CLAUDE.md) at another port. With the first open,
set the row to the second port with `set-mcp-port.mjs` and launch the copy. Record:

1. The first still answers on 7796 with its own app (`which-app.mjs` / `list_modules`), for 10+ minutes and after
   opening and closing Preferences without changing anything.
2. The second comes up on its port with its app.
3. Close the first: what port the row holds afterwards, and the second still answers.
4. Studio Pro's shared log (`log\11.12.6\log.txt`): whether two instances writing one file still lets
   `Get-McpFix` tell which one's server was disposed (lines carry a pid or not).
5. The run configuration (`set-run-config.mjs`, same row) behaves the same way as the port.

Stop here if 1 or 2 fails; record it in research-notes and close the ticket as "can't".

**Step 2 — launcher changes (suite release).** If the spike holds:

- `launch-core.ps1` `Get-OpenProblems`: drop the "same version open" refusal. Keep "this app already open",
  "open in another version", and "version can't be read" (an elevated one still can't be checked).
- Launch is serialised per version: take the existing per-version lock (`open-on-start-<version>.lock`) for every
  launch, not only the session-start one, and hold it from the port write until the new Studio Pro's MCP answers
  on its port. That stops two launches, or a close writing back, from landing between the write and the read.
- After the launch, prove the new port serves **this** app (not just answers), and re-ping every other open
  Studio Pro of the version on its project's port; any that moved is reported loudly.
- Two workspaces on one version must have different `mcpPort`s: the existing "port already listening" check
  covers the open case; add a dry-run note when another known project on the version shares the number.
- `revive.mjs`: drop "another Studio Pro of the version is open" from its can-reopen checks; it already picks
  the right process by the `.mpr.lock` pid.
- `autonomous/scripts/open-app.ps1` and `planning/tools/open-app.ps1`: same change (the planning tool can just
  defer to the suite's checks).
- Docs: `open-studio-pro/SKILL.md` section 2, `studio-pro-authoring/reference/scripts.md`, research-notes, a
  CHANGELOG entry (a minor bump; nothing for projects to do).
- Tests: update `open-on-start.test.mjs` and any test that asserts the refusal; add one for the lock being held
  across a launch.

**Known cost to accept:** a preference Josh changes by hand in one Studio Pro can be lost when the other of the
same version closes later (whole-row write-back). Say so in the skill.

## Acceptance criteria

- [ ] The spike's five questions are answered with evidence in Notes, and research-notes is updated.
- [ ] If the spike fails: the ticket closes as cancelled with the finding, and nothing in the suite changes.
- [ ] With the throwaway open, `open-studio-pro -WhatIf` on a second 11.12.6 app reports no refusal for it.
- [ ] Launching that second app leaves both answering, each on its own port with its own app, shown by
      `which-app.mjs` on each port.
- [ ] Closing either one leaves the other answering on its port.
- [ ] Two launches on one version started together open one after the other, never both writing the port at once.
- [ ] The same-app-already-open and another-version refusals still fire.
- [ ] Plugin tests pass; released per the README's *Releasing* steps, `release` branch moved.

## Notes
