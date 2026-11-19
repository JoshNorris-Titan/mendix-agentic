---
id: SPB-057
title: "A hand session can't run the model-service scripts past Gate 1 — task queues and scheduled events stuck"
type: bug
status: in-progress
priority: P1
epic: 
estimate: M
assignee: josh
labels: [suite, autonomous, hand-session]
depends_on: []
requested_by: 
---

# SPB-057 — A hand session can't run the model-service scripts past Gate 1 — task queues and scheduled events stuck

## Context

Reported from WebCoQuote (Sales app, Studio Pro 11.12.2, suite 2.20.0) on 2026-11-19. A session Josh drives by hand was on Gate 3 of `email-templates`, with Gate 1 approved (`work/gate-1/email-templates.json`, round 2, `"approved"`) and the plan stop skipped (`workflow.skip: ["plan"]`). The plan still needed `SalesQuotation.TaskQueue_SendEmails` (1 thread, not cluster-wide), `SalesQuotation.SE_SendQueuedEmails` (every minute, runs `SUB_SE_SendQueuedEmails`), and `queue-use` on the `Email_Connector.SE_SendQueuedEmails` call. Josh said "just do these". Every route was shut, so the step fell back to Josh by hand:

1. **MCP** can't create `Queues$Queue` / `ScheduledEvents$ScheduledEvent` (expected; `tools.md` routes them to `jobs.mjs`).
2. **`jobs.mjs`** goes through `model.mjs`, which calls `checkGate(currentTicket(), 3)` (`skills/autonomous/scripts/model.mjs:38`; also `convert.mjs:21`, `commit.mjs:68`). That only passes with a hands-off run's state:
   - a current ticket in `.claude/state/current-ticket`, which only `start.mjs` writes, and `start.mjs` refuses a dirty checkout (always dirty mid-ticket);
   - a plan-approval line in the plan's `## Approvals`, which only `serve.mjs` writes from the review page. A project with no plan stop has no review page, and `require-approval.mjs` rightly stops the session writing the line;
   - the model service on `autonomous.modelPort` (8787), which only `open-app.ps1` starts (`--enable-automation-mode`). `open-studio-pro.ps1` doesn't, so a hand launch gets `ECONNREFUSED 127.0.0.1:8787`.
3. **No UI automation** for "Add other → Task queue / Scheduled event" in a hand session.

**The contradiction:** `require-approval.mjs`'s header says its gate binds only a hands-off run (`MENDIX_AUTONOMOUS_RUN`) and a hand session keeps the project's own gates. The scripts call `checkGate` directly, so a hand session still needs the hands-off run's review-page approval, and the project's own Gate 1 approval is never consulted.

If not fixed: in a hand session, every model-service write (queues, events, `queue-use`, layouts, security, conversions) goes back to Josh by hand, even after he has approved the work.

## Acceptance criteria

- [ ] In a hand session (no `MENDIX_AUTONOMOUS_RUN`), `model.mjs`'s write gate (and `convert.mjs`, `commit.mjs`, any other `checkGate` caller that writes) passes on the project's own approval: `work/gate-1/<ticket>.json` approved for its latest round, plus `work/plans/<ticket>.md` exists (and, unless the project skips the plan stop, the plan's own approval), for the ticket named by `--ticket <name>` or the plan in progress
- [ ] In a hand session with no such approval, the write is still refused, with a message that names the hand-session route (not the review page)
- [ ] A hands-off run's gate is unchanged (current ticket + review-page line); tests cover both modes
- [ ] `open-studio-pro` can launch with `--enable-automation-mode` and start the model service, by an option or a project setting, so a hand session reaches `jobs.mjs` without relaunching through `open-app.ps1`
- [ ] Proof on the throwaway app (or a proof copy): a hand session past Gate 1 runs `jobs.mjs queue-new`, `event-new` and `queue-use`; output in Notes
- [ ] Plugin release (version bump, CHANGELOG saying what a project gets), plugin tests pass, `release` branch moved
- [ ] `studio-pro-authoring` / `tools.md` / README say how a hand session reaches the model-service scripts
- [ ] Diff reviewed by a fresh no-context subagent

## Notes

Side issues from the same report are SPB-058 (error gate tracks a refused create) and SPB-059 (approval hook blocks writes that quote its wording).

Reporter's optional idea, not in the criteria: a way to make a ticket current in a hand session without `start.mjs`'s clean-checkout rule, since a hand session already takes `git stash create` restore points before each write. Covered by `--ticket` above if that's chosen.

Repro: open an 11.12.2 workspace with `workflow.skip: ["plan"]` and an `autonomous` block via `open-studio-pro.ps1`; approve a Gate 1 whose plan needs a task queue; run `node <suite>/skills/autonomous/scripts/jobs.mjs queue-new SalesQuotation.TaskQueue_SendEmails --parallel 1 --cluster-wide false` → `ECONNREFUSED 127.0.0.1:8787`; after relaunch with `open-app.ps1` → `no current ticket. Model writes wait for Josh's approval on the review page.`
