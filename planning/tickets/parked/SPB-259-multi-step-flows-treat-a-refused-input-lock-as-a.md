---
id: SPB-259
title: Multi-step flows treat a refused input lock as a clear failure, and revive holds the lock across close and reopen
type: bug
status: ready
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, ui]
depends_on: []
requested_by: 
---

# SPB-259 — Multi-step flows treat a refused input lock as a clear failure, and revive holds the lock across close and reopen

## Context

Found by the no-context review of the mendix-agentic **1.25.0** release (2026-11-07), which shipped SPB-255: the
Studio Pro UI scripts take the machine-wide input lock (`Globalgentic-input`, shared with studio-agentic's AI Studio
driver) and refuse instead of acting while another agent holds it. The single scripts refuse cleanly, but the
multi-step flows that call them don't treat a refusal as a failure, so a project can be left half-done:

- `skills/autonomous/scripts/run.mjs:143-144` — the end-of-run `close-app.ps1` is refused, run.mjs only says "Studio Pro
  didn't close: ..." and still finishes **done / exit 0**, with Studio Pro left open. The next ticket's branch step
  (`start.mjs --branch`) needs it closed.
- `skills/autonomous/scripts/commit.mjs:93` (the route without Studio Pro) and `skills/autonomous/scripts/park.mjs:32`
  run `close-app.ps1` through `execFileSync`, so a refusal surfaces as a raw Node stack trace.
- `skills/open-studio-pro/scripts/revive.mjs` (review cited :206-209; the close is `closeScript`, the reopen at ~:193) —
  in the hands-off route the close step holds the lock only in its own PowerShell process, then releases it before
  `autonomous/scripts/open-app.ps1` reopens. Another agent can take the lock in between: the reopen is refused and
  Studio Pro is left **closed**. mendix-starter's `scaffold-model-structure` runs revive after each module.

The 1.25.0 CHANGELOG entry (corrected after release) points projects at this ticket for these cases.

## Acceptance criteria

- [ ] run.mjs: a refused (or otherwise failed) end-of-run close-app ends the run with a clear `REFUSED`/failed outcome
      and a non-zero exit, not "done"; the summary says Studio Pro is still open and must be closed before the next
      branch step.
- [ ] commit.mjs and park.mjs: a refused close-app prints a one-line `REFUSED`/failed message naming the input lock and
      exits non-zero, with no stack trace.
- [ ] revive.mjs hands-off route: the input lock is held from before the close until the reopen has finished (one
      holder across both), so another agent can't take it in between; a refusal before the close closes nothing.
- [ ] Tests cover each of the above with a test mutex held by another process (run, commit, park, revive hands-off).
- [ ] Ships in a mendix-agentic release with a CHANGELOG entry; `node --test` passes.

## Notes

Source: no-context review of the 1.25.0 release, 2026-11-07. Related: SPB-255 (the lock), SPB-260 and SPB-261 (other
input-lock findings from the same review).

2026-11-08, from closing SPB-256 (suite 1.26.0): revive outside hands-off runs now closes and reopens in one
PowerShell process under one hold of the input lock (locked-launch.mjs closePid), so that route can no longer close
Studio Pro and then be refused. The hands-off route (closeStudioPro, then open-app.ps1 taking the lock again) still
can, and is the part of this ticket that remains for revive.
