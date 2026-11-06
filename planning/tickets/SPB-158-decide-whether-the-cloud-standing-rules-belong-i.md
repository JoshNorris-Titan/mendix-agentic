---
id: SPB-158
title: Decide whether the Cloud standing rules belong in every session
type: spike
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-158 — Decide whether the Cloud standing rules belong in every session

## Context

From SPB-139's review and evidence (Josh, 2026-11-04: ticket it for the suite). SPB-111's cut moved the standing Cloud rules (never deploy, never use the hosted deploy MCP, read the Portal only read-only through cloud-read.mjs with a GET-only token, never restore a production backup into non-production) out of project CLAUDE.md files into release-runbook and check-logs, which load only on their trigger; core.md doesn't carry them. Brookfield's and Ameristar's cuts both lose them from every session. Also: release-runbook's standing rules point at docs/environments.md, which Brookfield doesn't have.

## Acceptance criteria

- [x] A decision is recorded: the Cloud standing rules go in the suite core, in each project's rules, or stay in the release skills
- [x] Whatever is decided is done for Brookfield and Ameristar, including the missing docs/environments.md pointer

## Notes

From SPB-140 (2026-11-04, Ameristar): the same cut dropped Ameristar's "Environments and releases" rules (never restore a production backup into non-production, no secrets in the model or run configurations, read the Portal only through `cloud-read.mjs`, never the hosted deploy MCP, never deploy). Unlike Brookfield, Ameristar has `docs/environments.md`.

**Options (2026-11-05).** (a) The suite core: every session on every project reads them; `core.md` is at 4,443 of its 5,000 characters, room for one short bullet. (b) Each project's own rules: four copies of the same lines, against the rule that two projects needing a rule moves it into the suite. (c) Stay in `release-runbook` / `check-logs`: they load only when a release or a log check starts, so a session that touches the Portal, a constant or a backup any other way never sees them.

**Decision (recommended, pre-approved by Josh for this pass): (a) the suite core**, one short bullet; the release skills keep the detail. The rules are the same for all four projects, they are safety rules, and breaking one (a deploy, production data restored into a non-production database) can't be undone, so they belong with the safety floor every session reads. Suite change: SPB-183. Until each project takes that release, Brookfield and Ameristar carry an interim "Mendix Cloud, read only" line in `CLAUDE.md` pointing at SPB-183, which removes it.

**Done for the two projects (2026-11-05):**
- Brookfield (`C:\Users\Josh\code\JoshNorris-Titan\Brookfield`): `CLAUDE.md` gains the interim line; new `docs/environments.md`, the file the release runbook and `environment-register.md` point at. Brookfield has no Cloud environment yet (setup step 9 was skipped; its BT-1601 sets them up), so the file says so, names the planned test, acceptance and production environments from `docs/tickets.md` E16, and carries the standing rules. Workspace commit `b0a95d9`, pushed to `origin/main`.
- Ameristar Orion X (`C:\Users\Josh\Mendix\Ameristar Orion X`): `CLAUDE.md` gains the interim line, pointing at its existing `docs/environments.md`. Workspace commit `01de09b`, pushed to `origin/main`.
