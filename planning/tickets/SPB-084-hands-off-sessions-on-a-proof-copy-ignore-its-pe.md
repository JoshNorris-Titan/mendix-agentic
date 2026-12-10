---
id: SPB-084
title: Hands-off sessions on a proof copy ignore its permissions.allow (workspace not trusted)
type: spike
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-084 — Hands-off sessions on a proof copy ignore its permissions.allow (workspace not trusted)

## Context

From SPB-076 (2026-12-09): the unattended claude -p sessions logged 'Ignoring 10 permissions.allow entries... workspace has not been trusted' (planning/reviews/spb-076-evidence/workflow-allowed-tools.txt). Find whether a project's own allow list matters to hands-off runs and whether kickoff should trust the workspace or rely on --allowedTools only.

## Acceptance criteria

- [x] What an untrusted workspace loses is known: only `permissions.allow` (and `additionalDirectories` per the docs); ask/deny rules, hooks, env, MCP servers and skills still apply
- [x] With kickoff's `--allowedTools` grant, an untrusted run behaves like a trusted one except for tools the project allows beyond kickoff's list (observed with WebSearch, E8/E9)
- [x] The official way trust is granted is recorded
- [x] The AOX-1176 run was checked: none of its denials came from trust
- [x] Decision: kickoff never trusts the workspace; `--allowedTools` stays a run's only grant
- [x] run.md rule and kickoff comment are in place
- [x] A guard test pins kickoff's list and bans trust-granting writes (test/workspace-trust.test.mjs)

## Notes

2026-12-10 (autonomous session wave 1):
- Code: 17ce6a8, 0df87bc (kickoff.ps1 comment, run.md, test/workspace-trust.test.mjs).
- Evidence: planning/reviews/spb-084-evidence/finding.md and out/E1-E9 summaries; probe/ scripts.
- Tests: 639 pass, 3 timing failures that passed alone, on the branch.
- Review: one no-context round; fixes (evidence in repo, E8/E9 WebSearch probe, guard test) done.
- Decisions left to Josh filed as tickets: allow WebSearch in kickoff's list; per-workspace trust.
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
- Follow-ups: SPB-102, SPB-103 (decisions for Josh).
