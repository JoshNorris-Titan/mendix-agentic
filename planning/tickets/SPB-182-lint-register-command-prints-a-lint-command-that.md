---
id: SPB-182
title: lint-register --command prints a lint command that gives a BLIND RUN on a project with no full catalog
type: bug
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [lint]
depends_on: []
requested_by: 
---

# SPB-182 — lint-register --command prints a lint command that gives a BLIND RUN on a project with no full catalog

## Context

Found on SPB-169 (2026-11-05). On WebCoQuote, running exactly what `lint-register.mjs --command` prints (mxcli lint -p ... --exclude System) built a fast-mode catalog and gave 361 findings, which the register then rejects as BLIND RUN. A full catalog had to be built first (`mxcli search "anything" -q --format names`, per refresh-catalog.md) before the run counted (567). --command could print the full-catalog step too, or the lint command could force it, so the one printed command always gives a run that counts.

## Acceptance criteria

- [ ] Running exactly what `lint-register.mjs --command` prints, on a project with no catalog, gives a run whose catalog line says full mode
- [ ] A suite test covers it, and the change ships as a suite release with a CHANGELOG entry

## Notes
