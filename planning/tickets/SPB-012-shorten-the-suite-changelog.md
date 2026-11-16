---
id: SPB-012
title: Shorten the suite changelog
type: chore
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite, cut-review]
depends_on: []
requested_by: 
---

# SPB-012 — Shorten the suite changelog

## Context

CHANGELOG.md is ~1,800 lines across 53 releases. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [x] Older entries moved to CHANGELOG-archive.md, recent minor versions kept
- [x] upgrade-suite still shows what a project gets (checked against how it reads the file)
- [x] Diff reviewed by a fresh no-context subagent

## Notes

**Evidence (2026-11-16).** CHANGELOG.md ~1,860 → 248 lines; pre-2.0.0 in CHANGELOG-archive.md. suite-release.mjs reads sections newer than a project's version; all projects are on 2.3.1, which is kept. Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
