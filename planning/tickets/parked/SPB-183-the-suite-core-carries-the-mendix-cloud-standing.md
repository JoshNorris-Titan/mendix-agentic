---
id: SPB-183
title: The suite core carries the Mendix Cloud standing rules
type: story
status: backlog
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-183 — The suite core carries the Mendix Cloud standing rules

## Context

Decided by SPB-158 (2026-11-05). SPB-111's cut moved the Mendix Cloud standing rules out of project
`CLAUDE.md` files into `release-runbook` and `check-logs`, which load only when a release or log check
starts, so an ordinary session on any project no longer carries them. They hold for every project
(all four apps run on Mendix Cloud) and breaking one can't be undone (a deploy, a production backup
restored into a non-production database), so they belong in the suite's core, read by every session.
The release skills keep the detail. Brookfield and Ameristar carry an interim copy of the rule in
their `CLAUDE.md` (pointing here) until they take the release; Titan Time and WebCoQuote get it from
the core alone.

## Acceptance criteria

- [ ] `core.md` has one short Mendix Cloud bullet: Claude never deploys and never uses Mendix's hosted deploy MCP server; it reads the Portal only through `release-runbook`'s `cloud-read.mjs` (GET only, read-only token); never restore a production backup into a non-production environment; no secrets in the model or run configurations; the project's environments are in `docs/environments.md`
- [ ] `core.md` stays under its 5,000-character limit and `core.test.mjs` passes (the full plugin test run is green)
- [ ] `release-runbook`'s "Standing rules, every session" says the core carries the rules and keeps only the detail, and says what to do when a project has no `docs/environments.md` yet (point at `scaffold-environments`, or a project ticket that writes it)
- [ ] Shipped as a suite release: version bumped, `CHANGELOG.md` entry naming the interim lines Brookfield and Ameristar remove
- [ ] Brookfield and Ameristar take the release and delete their interim "Mendix Cloud, read only" line from `CLAUDE.md`; session start on each shows the rule from the core

## Notes

Interim lines: Brookfield `CLAUDE.md` and Ameristar Orion X `CLAUDE.md`, "Mendix Cloud, read only" (SPB-158).
