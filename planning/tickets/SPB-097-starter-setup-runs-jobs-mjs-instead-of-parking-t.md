---
id: SPB-097
title: Starter setup runs jobs.mjs instead of parking the scheduled events
type: story
status: in-progress
priority: P3
epic: 
estimate: M
assignee: josh
labels: [starter]
depends_on: []
requested_by: 
---

# SPB-097 — Starter setup runs jobs.mjs instead of parking the scheduled events

## Context

From SPB-054 (2026-12-10): a starter setup run has no model service (the workspace template has no autonomous.app/modelPort) and skips Gate 1, so model.mjs's write gate refuses jobs.mjs and the events are parked under Sitting B6. Give setup the model service and a write approval for setup (new-mendix-project SKILL.md, scaffold-workspace).

## Acceptance criteria

- [ ] **Model service settings.** `scaffold-workspace` switches the suite's model-service settings on for a new app
      (the suite's `autonomous/scripts/setup.mjs` from the workspace root), so `.claude/mendix-project.json` has
      `autonomous.app` and `autonomous.modelPort` (`mcpPort + 1000`), and the suite's launch plan (`launch.mjs`) for
      that workspace starts the model service. Proven on a temp workspace filled from the starter's template.
- [ ] **Studio Pro opened with the model service.** The Studio Pro Josh opened at the kickoff has no model service, so
      setup reopens it once through the suite before Sitting A: `revive.mjs --model-service` restarts a Studio Pro whose
      MCP answers but whose model service doesn't, and does nothing when both answer (or when the project has no
      model-service settings). Proven with a fake MCP server and a fake model service, dry runs only.
- [ ] **A setup write approval.** A new suite command `autonomous/scripts/setup-approval.mjs start|end|status` records
      it in `.claude/state/setup-approval.json`; while it holds, `writeGate()` (and so `model.mjs`, `jobs.mjs`,
      `restructure.mjs`, `gate.mjs 3`) passes in a session Josh drives. `start` refuses in a hands-off run, without
      `work/setup.md`, once any ticket work exists, and after `end`.
- [ ] **Narrowly scoped.** The setup approval never applies in a hands-off run (`MENDIX_AUTONOMOUS_RUN`); never once
      ticket work exists (a Gate 1 record, a plan in `work/plans`, a current ticket, or `MENDIX_TICKET`); not past its
      24-hour limit or after `end`; never for an app other than the workspace's own; and a malformed record counts for
      nothing. Every existing hand-session and hands-off gate test still passes unchanged.
- [ ] **jobs.mjs runs in setup.** With fakes only (a temp workspace, a temp `LOCALAPPDATA` token, a fake model service):
      `jobs.mjs event-new Core.ChangeLog_Prune …` (the starter's own line) is refused before `start` and after `end`, and
      writes the event (read back) while the setup approval holds.
- [ ] **Starter docs.** `new-mendix-project` starts the approval after step 1 and ends it after the final pass;
      `scaffold-workspace` runs `setup.mjs` and `revive.mjs --model-service`; `scheduled-jobs.md`, `manual-steps.md`
      and `scaffold-core-module` say setup runs `jobs.mjs` itself, with Sitting B6 only as the fallback when the model
      service can't be reached. A starter test keeps those commands present and runnable.
- [ ] **Suite docs.** `autonomous/reference/tools.md`, `approvals.mjs`'s header and `open-studio-pro` (revive) describe the
      setup route and its limits.

## Notes
