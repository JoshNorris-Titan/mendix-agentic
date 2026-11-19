---
id: SPB-048
title: Two suite tests fail on main — lint-register no-catalog run and open-on-start Bash quoting
type: bug
status: cancelled
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-048 — Two suite tests fail on main — lint-register no-catalog run and open-on-start Bash quoting

## Context

Found closing SPB-046 (2026-11-18). On main, and on 887a19b in a clean worktree, node --test plugins/mendix-agentic/test/*.test.mjs fails two tests: lint-register.test.mjs '--command: running exactly what it prints on an app with no catalog gives a full-mode run' and open-on-start.test.mjs 'the launch command quotes the workspace for Bash: \, backticks, \ and ' stay as written (review round 2)'. Every release's test run carries them as known failures until fixed, which hides a new failure among them.

## Acceptance criteria

- [ ] The lint-register no-catalog test passes, or the test is corrected if the behaviour it checks changed on purpose (say which in Notes)
- [ ] The open-on-start Bash quoting test passes, or is corrected likewise
- [ ] `node --test plugins/mendix-agentic/test/*.test.mjs` shows 0 failures

## Notes

- 2026-11-18 (closing SPB-047): both tests passed here on 452e4c5, in the full run (555/555) and alone (lint-register "--command … no catalog", open-on-start "quotes the workspace for Bash"). They may depend on the machine state or have been fixed by another change; check before working this, and cancel it if they still pass.

- 2026-11-19 (closing SPB-051): `node --test plugins/mendix-agentic/test/*.test.mjs` on main plus the 2.18.0 changes ran 568 tests, 568 pass, 0 fail, including lint-register and open-on-start. Check whether the two failures still reproduce before working this; they may depend on the machine or the environment.
- 2026-11-19 (closing SPB-052): cancelled. Both tests pass again: 'output with no catalog line…' and '--command: running exactly what it prints on an app with no catalog…' are ok in two full runs today (580/580, 0 failures). Second time in a row they pass on main; reopen with the failing output if they fail again.
