---
id: SPB-057
title: "A hand session can't run the model-service scripts past Gate 1 — task queues and scheduled events stuck"
type: bug
status: done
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

- [x] In a hand session (no `MENDIX_AUTONOMOUS_RUN`), the model write gate (`model.mjs`, `convert.mjs`, `gate.mjs 3` with no ticket) passes on the project's own approval: `work/gate-1/<ticket>.json` approved for its latest round, plus the plan written (`work/plans/<ticket>.md` or `<ticket>-<date>.md`), for the ticket named by `MENDIX_TICKET` or else the work in progress (the ticket whose Gate 1 record or plan changed last, approved or not; a run's review-page approval counts only for that same ticket). (Gate 1, 2026-11-19: no separate plan approval; `commit.mjs` stays a hands-off run's only.)
- [x] In a hand session with no such approval, the write is still refused, with a message that names the hand-session route (not the review page)
- [x] A hands-off run's gate is unchanged (current ticket + review-page line); tests cover both modes
- [x] `open-studio-pro` starts the model service on every launch of a project set up for it (`autonomous.app` and `autonomous.modelPort`), without automation mode, so a hand session reaches `jobs.mjs` without relaunching through `open-app.ps1` (Gate 1, 2026-11-19: always, and the service only)
- [x] Proof on the throwaway app (or a proof copy): a hand session past Gate 1 runs `jobs.mjs queue-new`, `event-new` and `queue-use`; output in Notes
- [x] Plugin release (version bump, CHANGELOG saying what a project gets), plugin tests pass, `release` branch moved
- [x] `studio-pro-authoring` / `tools.md` / README say how a hand session reaches the model-service scripts
- [x] Diff reviewed by a fresh no-context subagent

## Notes

Side issues from the same report are SPB-058 (error gate tracks a refused create) and SPB-059 (approval hook blocks writes that quote its wording).

Reporter's optional idea, not in the criteria: a way to make a ticket current in a hand session without `start.mjs`'s clean-checkout rule, since a hand session already takes `git stash create` restore points before each write. Covered by `--ticket` above if that's chosen.

Repro: open an 11.12.2 workspace with `workflow.skip: ["plan"]` and an `autonomous` block via `open-studio-pro.ps1`; approve a Gate 1 whose plan needs a task queue; run `node <suite>/skills/autonomous/scripts/jobs.mjs queue-new SalesQuotation.TaskQueue_SendEmails --parallel 1 --cluster-wide false` → `ECONNREFUSED 127.0.0.1:8787`; after relaunch with `open-app.ps1` → `no current ticket. Model writes wait for Josh's approval on the review page.`

**Gate 1 (2026-11-19).** Page `planning/reviews/spb-057-gate-1.html`. Josh's answers: go-ahead in his own session = first gate approved and plan written; the model service on his launch = always, when the project is set up for it. Approved.

**Evidence (2026-11-19).**
- Tests: `node --test plugins/mendix-agentic/test/*.test.mjs` → 586 pass, 0 fail. New: six-gates "a session Josh drives: model writes pass on his Gate 1 approval…" (unapproved, earlier round, bad answer, no plan, dated plan, MENDIX_TICKET, latest plan wins, prefix plan doesn't count; a run refused with the review-page message); open-studio-pro "Josh's launch turns on the model service, and only that…" and "the launchers share one model-service step".
- Proof on the throwaway (11.12.6) through a proof workspace `C:\Users\Josh\Mendix\spb-057-proof` (checkout = spb-throwaway, `autonomous: { app: spb057, modelPort: 8796 }`), evidence in `planning/reviews/spb-057-evidence/`:
  - `open-studio-pro.ps1 -Workspace …` launched `studiopro.exe --web-server-port=8796 --web-server-host=127.0.0.1 --web-server-access-token=<guid>`, no `--enable-automation-mode`; the service answered (400 with no app, then reads once open). The launch itself stopped at Studio Pro's Sign In window (11.12.6 wasn't signed in; Josh signed in), so the launcher's 5-minute lock wait timed out first. That is the normal launch's behaviour, not this change.
  - `1-refused-before-approval.txt`: `jobs.mjs queue-new` refused with the hand-session message before Gate 1 was approved.
  - `2-hand-session-writes.txt`: with Gate 1 approved and no MENDIX_TICKET or MENDIX_AUTONOMOUS_RUN, `gate.mjs 3` ok; `queue-new`, `event-new --every-minutes 1` and `queue-use` all succeeded and read back.
  - `3-mx-check.txt`: `mx check` 0 errors with the queue, the event and the changed flow on disk.
  - `4-cleanup.txt`: `queue-off`, `delete event`, `delete queue`. **`delete event` also deleted MF_SPB021_Caller and MF_SPB021_Target** (the throwaway's existing SPB-021 fixtures, which only the proof event used), as restructure's orphan rule does. Restored by closing Studio Pro and `git checkout HEAD` of the two units and the .mpr (the .mpr differed from HEAD only by those two Unit rows and the transaction id); throwaway `git status` clean, `mx check` 0 errors, every .mpr table identical to HEAD.
- **Reviews (fresh no-context subagents).** Round 1 on a7d4c32..working tree: (1) any leftover Gate 1 approval opened the gate, not just the work in progress: fixed, the ticket is now the newest Gate 1 record or plan, approved or not; (2) writes pass before a plan approval in projects with a plan stop: Josh's Gate 1 choice, left for him; (3) a run could clear `MENDIX_AUTONOMOUS_RUN` and self-write a Gate 1 record: deliberate circumvention, the gate catches slips (as the hook does), left for him; (4) release not cut: done; (5) token written before a failed launch: harmless, skipped; (6) `approval.at` unchecked and modelPort = mcpPort unwarned: fixed. Round 2 on the fixes: (1) an older run's review-page approval (current-ticket never cleared) still opened the gate for newer work: fixed, it counts only when its ticket is the work in progress; (2) `<ticket>.build-notes.json` counted as a ticket: fixed; (3) a non-integer modelPort silently got no service: now warns. The round-2 fixes (approvals.mjs writeGate/handTicket, launch.mjs warning, tests) weren't reviewed a third time.
- **Released** as mendix-agentic 2.21.0 (53c982b): tag `mendix-agentic--v2.21.0` and `release` both at 53c982b (`git ls-remote origin refs/heads/release`). Tests 586 pass, 0 fail.
- **Close-out (2026-11-19).** Discovered: SPB-060 (spike, backlog) for the plan-approval question the review raised. Not ticketed: deleting the proof event also deleted the microflows only it used, which is SPB-052's decided behaviour; Studio Pro 11.12.6 stopping at Sign In on a launch without automation mode is Studio Pro's own, noted in the 2.21.0 changelog. Invalidated: none (SPB-058 and SPB-059 still stand). Deferred: none. No decision records exist yet.
