---
id: SPB-237
title: Suite scripts print a raw stack trace in a workspace with no autonomous block
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-237 — Suite scripts print a raw stack trace in a workspace with no autonomous block

## Context

From SPB-132's review (2026-12-18, probe 9). In a workspace whose .claude/mendix-project.json has no autonomous block, skills/autonomous/scripts/config.mjs throws while it is loaded, before setup-approval.mjs's own try/catch, so setup-approval.mjs start/begin/end (and the other CLIs that import config.mjs) print a raw Node stack trace instead of a one-line REFUSED naming the missing block. Predates SPB-132. Catch it in each CLI (or make config.mjs export an error instead of throwing at import) and print one plain line, with a test.

## Acceptance criteria

- [x] In a workspace with no autonomous block, every command that loads config.mjs (setup-approval.mjs, gate.mjs, nanoflow.mjs, jobs.mjs and the rest) prints one REFUSED line and exits 1, with no stack trace.
- [x] The line names the missing block, the setup.mjs command that adds it, and the autonomous skill's SKILL.md.
- [x] With no settings file at all the command also refuses in one line, and a command run through a junction to the scripts folder still does.
- [x] Imported from outside the scripts folder (hooks, tests), config.mjs still throws, and require-approval behaves as before (passes with the mode off, blocks when the block is there but settings can't load).
- [x] The tests for each case and the whole suite pass.

## Notes

**Close-out (2026-12-18)**

- Criterion 1: `planning/reviews/SPB-237-evidence/after-demo.txt`: setup-approval.mjs start, gate.mjs, nanoflow.mjs list and jobs.mjs list each print one REFUSED line, exit 1. `round2-config-missing-block-test.txt` "every command that loads config.mjs, in a workspace with no autonomous block: one REFUSED line, no stack, exit 1" passes.
- Criterion 2: `after-demo.txt` (the line text: "has no \"autonomous\" block. Add it with node .../setup.mjs ... (the autonomous skill's SKILL.md, \"Switching it on\")").
- Criterion 3: `round2-config-missing-block-test.txt`: "no settings at all ... one REFUSED line, exit 1" and "a command run through a junction to the scripts folder still refuses in one line" pass.
- Criterion 4: `round2-config-missing-block-test.txt`: "imported from outside the scripts folder, config.mjs still throws", the two require-approval tests and "a workspace with the block: config.mjs apps still prints its settings" pass.
- Criterion 5: `round2-config-missing-block-test.txt` 7/7; `round2-hooks-test.txt` 39/39; `suite-tests.txt` 1054 pass, 0 fail, 6 skipped (first commit).
- Commits: be6f836c, 004f84e7 (review round 1: real paths for the command check, so junctions, symlinks, 8.3 names and subst drives work; require-approval test). Merged to main as f4dd70e3. (e9fe119f only filed the ticket.)
- Review: 2 rounds. Round 1 found the command check compared paths as written (a junction or 8.3 name printed the stack again) and the require-approval test didn't reach the failed load; both fixed in one small round.
- Known limits: none written down. The whole suite was run on the first commit; round 2 ran the config and hook tests.
