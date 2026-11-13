---
id: SPB-246
title: Auto-push checks everything staged and adds files in batches
type: bug
status: ready
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-246 — Auto-push checks everything staged and adds files in batches

## Context

Found by a cold review of the copy in studio-agentic (SAG-013, 2026-11-06). Two defects in plugins/*/hooks/auto-push.mjs (suite 1.22.0): (1) it checks only the paths it stages itself, so a file already staged by hand (a credentials file, a big file, a path under the checkout dir) rides into the commit and is pushed unchecked; (2) it runs one git add with every changed path, so a few hundred new files can exceed Windows' ~32K command-line limit and fail every turn. studio-agentic fixed both: plugins/studio-agentic/hooks/auto-push.mjs lines 63-97 (a problem(rel) check, git add in batches of 100, then the whole staging area is checked and nothing is committed if any staged path fails). Not changed in mendix-agentic.

## Acceptance criteria

- [ ] A secret-looking or over-5 MB file staged by hand before the hook runs is not committed or pushed, and the session gets a message naming it
- [ ] A path under the project's checkout dir staged by hand is refused the same way
- [ ] 600 new files in one turn are committed and pushed in one go on Windows
- [ ] The fix ships as a suite release with a CHANGELOG entry

## Notes
